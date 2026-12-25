import { describe, expect, it } from 'vitest';
import { compileVariant, validateVariant } from '@chesslike/engine';
import { registry } from '@chesslike/variants';
import { sameVariant } from './library';
import { baseIdOf, isUnchanged, parseJson, pretty, standalone, write, type Bases } from './model';

const bases: Bases = Object.fromEntries([...registry].map(([id, entry]) => [id, entry.variant.def]));
const resolve = (id: string) => bases[id];

describe('the draft a whole definition is written as', () => {
  it('is the difference from the base and means the same variant', () => {
    for (const [id, base] of Object.entries(bases)) {
      const next = compileVariant({ ...structuredClone(base), id: 'next', name: 'Next', extends: id, rules: ['royal-safety', { winOnChecks: 2 }], turn: { pass: 'whenStuck' } }, { resolve });
      const draft = write(base, next.def);
      expect(baseIdOf(draft)).toBe(id);
      expect(draft).toMatchObject({ id: 'next', name: 'Next', extends: id, turn: { pass: 'whenStuck' } });
      const again = validateVariant(draft, { resolve });
      expect(again.ok).toBe(true);
      // `basedOn` names the base the draft was written against, which is not `next`'s here.
      const { basedOn: _written, ...resolved } = again.resolved!;
      const { basedOn: _inherited, ...expected } = next.def;
      expect(sameVariant(resolved, expected), id).toBe(true);
    }
  });

  it('is the whole variant when there is no base', () => {
    const draft = write(null, bases.mini!);
    expect(draft).not.toHaveProperty('extends');
    expect(draft).not.toHaveProperty('basedOn');
    expect(sameVariant(draft, bases.mini)).toBe(false); // mini itself says what it extends
    expect(validateVariant(draft).ok).toBe(true);
    expect(standalone(bases.mini!)).not.toHaveProperty('extends');
  });

  it('drops a description only when there is none', () => {
    const base = bases.classic!;
    const { description: _description, ...bare } = base;
    const [withDescription, without] = [write(base, { ...bare, id: 'x', name: 'X', description: 'Some words' }), write(base, { ...bare, id: 'x', name: 'X' })];
    expect(withDescription.description).toBe('Some words');
    expect(without).not.toHaveProperty('description');
  });
});

describe('JSON text', () => {
  it('parses into a draft, or says why it cannot', () => {
    expect(parseJson('{"id":"a"}')).toEqual({ draft: { id: 'a' } });
    expect(parseJson('[1]')).toEqual({ error: 'A variant must be a JSON object.' });
    expect(parseJson('{')).toEqual({ error: expect.stringContaining('JSON') });
  });

  it('is printed two spaces deep, with a final newline', () => {
    expect(pretty({ a: 1, b: [2] })).toBe('{\n  "a": 1,\n  "b": [\n    2\n  ]\n}\n');
  });

  it('tells a draft that changes nothing about its base', () => {
    expect(isUnchanged({ specVersion: 1, id: 'a', name: 'A', extends: 'classic', basedOn: { id: 'classic', version: '1.0.0' } })).toBe(true);
    expect(isUnchanged({ id: 'a', name: 'A', extends: 'classic', turn: { pass: 'always' } })).toBe(false);
    expect(isUnchanged({ id: 'a', name: 'A' })).toBe(false);
  });
});
