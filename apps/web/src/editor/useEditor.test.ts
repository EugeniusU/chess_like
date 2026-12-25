import { describe, expect, it } from 'vitest';
import { compileVariant, RULE_PRESETS, validateVariant, type Validation } from '@chesslike/engine';
import { registry } from '@chesslike/variants';
import { draftFor } from './library';
import { withRule } from './form';
import { NO_DRAFT, fresh, restored, step, type Model } from './useEditor';

const bases = Object.fromEntries([...registry].map(([id, entry]) => [id, entry.variant.def]));
const classic = bases.classic!;
const verdict = (draft: Record<string, unknown>): Validation => validateVariant(draft, { resolve: (id) => bases[id] });
const checks = RULE_PRESETS.find((p) => p.name === 'winOnChecks')!;

/** The editor with a new draft extending classic, checked by the engine. */
const started = (): Model => {
  const draft = draftFor('classic', 'Chess');
  return step(fresh({ draft, text: null }), { type: 'validated', draft, result: verdict(draft) }, bases);
};

describe('the editor model', () => {
  it('starts with a whole definition to edit, and nothing to undo', () => {
    const model = started();
    expect(model.whole?.id).toBe('my-variant');
    expect(model.past).toEqual([]);
    expect(step(NO_DRAFT, { type: 'undo' }, bases)).toBe(NO_DRAFT);
  });

  it('writes a form change as the difference from the base', () => {
    const model = step(started(), { type: 'change', edit: (whole) => withRule(whole, checks, true, { '': 3 }) }, bases);
    expect(model.draft).toEqual({
      specVersion: 1,
      id: 'my-variant',
      version: '0.1.0',
      name: 'My Chess',
      extends: 'classic',
      basedOn: { id: 'classic', version: classic.version },
      rules: [...classic.rules, { winOnChecks: 3 }],
    });
    expect(model.whole?.rules).toContainEqual({ winOnChecks: 3 });
    expect(verdict(model.draft).ok).toBe(true);
    expect(model.text).toBeNull();
    expect(model.past).toHaveLength(1);
  });

  it('ignores a form change while there is no whole definition', () => {
    const model = fresh({ draft: { id: 'x' }, text: null });
    expect(step(model, { type: 'change', edit: (whole) => whole }, bases)).toBe(model);
  });

  it('follows JSON edits and reports what does not parse', () => {
    const model = started();
    const typed = step(model, { type: 'json', text: '{"id":"a","name":"A","extends":"classic","turn":{"pass":"always"}}' }, bases);
    expect(typed.draft.turn).toEqual({ pass: 'always' });
    expect(typed.whole).toBeNull();
    expect(typed.jsonError).toBeNull();

    const broken = step(typed, { type: 'json', text: '{"id":' }, bases);
    expect(broken.jsonError).toEqual(expect.any(String));
    expect(broken.draft).toBe(typed.draft);

    // Formatting alone keeps the whole definition.
    const reformatted = step({ ...model, text: null }, { type: 'json', text: '{\n  "extends": "classic", "id": "my-variant", "version": "0.1.0", "specVersion": 1, "name": "My Chess"\n}' }, bases);
    expect(reformatted.whole).toBe(model.whole);
    expect(reformatted.past).toEqual([]);
  });

  it('takes the whole only from the verdict on the current draft', () => {
    const model = started();
    const changed = step(model, { type: 'change', edit: (whole) => withRule(whole, checks, true) }, bases);
    const stale = step(changed, { type: 'validated', draft: model.draft, result: verdict(model.draft) }, bases);
    expect(stale).toBe(changed);
    const broken = step(changed, { type: 'validated', draft: changed.draft, result: { ok: false, issues: [], resolved: null, info: null, cards: null, facts: null } }, bases);
    expect(broken.whole).toBeNull();
  });

  it('stores the same rules against another base, or as a complete variant', () => {
    const model = step(started(), { type: 'change', edit: (whole) => withRule(whole, checks, true) }, bases);
    const complete = step(model, { type: 'base', baseId: null }, bases);
    expect(complete.draft).not.toHaveProperty('extends');
    expect(complete.whole).toBe(model.whole);
    expect(sameRules(complete.draft)).toBe(true);

    const onMini = step(model, { type: 'base', baseId: 'mini' }, bases);
    expect(onMini.draft).toMatchObject({ extends: 'mini', basedOn: { id: 'mini' } });
    expect(sameRules(onMini.draft)).toBe(true);

    // A base the editor does not know changes nothing.
    expect(step(model, { type: 'base', baseId: 'nope' }, bases)).toBe(model);
    expect(step(model, { type: 'base', baseId: 'classic' }, bases)).toBe(model);
  });

  it('undoes and redoes draft and JSON text alike', () => {
    const model = started();
    const first = step(model, { type: 'json', text: '{"id":"a","name":"A"}' }, bases);
    const second = step(first, { type: 'json', text: '{"id":"b","name":"B"}' }, bases);
    expect(step(second, { type: 'undo' }, bases)).toMatchObject({ draft: first.draft, text: first.text, past: [expect.anything()], future: [expect.anything()] });
    expect(step(step(second, { type: 'undo' }, bases), { type: 'redo' }, bases)).toMatchObject({ draft: second.draft, text: second.text });
    // A new edit after an undo drops the redo history.
    const undone = step(second, { type: 'undo' }, bases);
    expect(step(undone, { type: 'json', text: '{"id":"c","name":"C"}' }, bases).future).toEqual([]);
  });

  it('comes back as it was left, also with JSON that was never finished', () => {
    const draft = { id: 'a', name: 'A' };
    const intact = restored({ draft, text: '{ "id": "a", "name": "A" }' });
    expect(intact).toMatchObject({ draft, text: '{ "id": "a", "name": "A" }', jsonError: null, past: [] });

    const unfinished = restored({ draft, text: '{ "id": "a", "name":' });
    expect(unfinished).toMatchObject({ draft, text: '{ "id": "a", "name":', jsonError: expect.any(String) });

    // Should the text parse to another variant, the text is the newer one.
    expect(restored({ draft, text: '{"id":"b","name":"B"}' })).toMatchObject({ draft: { id: 'b', name: 'B' }, jsonError: null });
    expect(restored({ draft, text: null })).toMatchObject({ draft, text: null, jsonError: null });
  });

  it('loads a draft in place of the current one, keeping the old one for undo', () => {
    const model = step(started(), { type: 'load', draft: { id: 'imported', name: 'Imported' }, text: '{ "id": "imported" }' }, bases);
    expect(model.draft.id).toBe('imported');
    expect(model.text).toBe('{ "id": "imported" }');
    expect(model.whole).toBeNull();
    expect(step(model, { type: 'undo' }, bases).draft.id).toBe('my-variant');
  });
});

/** Whether the draft compiles to classic chess with a win on three checks (the board differs). */
function sameRules(draft: Record<string, unknown>): boolean {
  const compiled = compileVariant(draft, { resolve: (id) => bases[id] });
  return compiled.def.rules.some((rule) => typeof rule !== 'string' && 'winOnChecks' in rule && rule.winOnChecks === 3);
}
