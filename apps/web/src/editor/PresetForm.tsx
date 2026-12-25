/**
 * The preset level of the editor: a form generated from the engine's preset table, editing the
 * whole (resolved) definition. A draft with errors has no whole to edit; the form then steps
 * aside for a notice that shows the way out (see `FormBlocked`).
 *
 * Controls commit only well-formed values, because a draft with errors locks the form.
 */
import { useId, useState, type ReactNode } from 'react';
import { RULE_PRESETS, TURN_PARAMS, customRules, ruleEnabled, turnParamValue } from '@chesslike/engine';
import type { ParamSpec, RulePreset, TurnParam, ValidationIssue, VariantDef, VariantInfo, Zone } from '@chesslike/engine';
import { IssueList } from './FeedbackPanel';
import {
  BOARD_LIMITS,
  ID_PATTERN,
  cellName,
  issuesAt,
  ruleValues,
  withBoard,
  withIdentity,
  withRule,
  withTurn,
  type Identity,
} from './form';
import { slugFor } from './library';
import type { Editor } from './useEditor';

type TurnKey = 'movesPerTurn' | 'pass' | 'samePieceTwice';

/** The parts of the draft the form shows; issues about anything else go to its closing note. */
const FORM_PATHS = ['specVersion', 'id', 'version', 'name', 'description', 'author', 'extends', 'basedOn', 'board', 'rules', 'turn'];

/** A field's text follows the draft's value, except while the user typed something that was not committed. */
function useFieldText(value: string): [string, (next: string) => void] {
  const [text, setText] = useState(value);
  const [committed, setCommitted] = useState(value);
  if (committed !== value) {
    // A new value from outside (undo, another control): the field shows it.
    setCommitted(value);
    setText(value);
  }
  return [text, setText];
}

const nonEmpty = (text: string): boolean => text !== '';
const matchesId = (text: string): boolean => ID_PATTERN.test(text);

/** A whole number in the text, or null for anything else. */
function wholeNumber(text: string): number | null {
  const trimmed = text.trim();
  return /^[+-]?\d+$/.test(trimmed) ? Number(trimmed) : null;
}

/** Whether an issue is about `path` itself or about something inside it (`board` covers `board.files`). */
function under(issue: ValidationIssue, path: string): boolean {
  return issue.path === path || (issue.path !== undefined && (issue.path.startsWith(`${path}.`) || issue.path.startsWith(`${path}[`)));
}

function issuesUnder(issues: readonly ValidationIssue[], ...paths: string[]): ValidationIssue[] {
  return issues.filter((issue) => paths.some((path) => under(issue, path)));
}

/** "whenStuck" → "When stuck"; "draw" → "Draw". */
function optionLabel(option: string): string {
  const words = option.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isZone(value: unknown): value is Zone {
  return typeof value === 'object' && value !== null && 'type' in value;
}

interface PresetFormProps {
  editor: Editor;
  /** The shipped variants, as the "Based on" choice lists them. */
  shipped: readonly VariantInfo[];
  /** Switches the page to the JSON view. */
  onShowJson(): void;
}

/** Replaces the form while there is no whole definition to edit: the draft is still being checked, or has errors. */
export function FormBlocked({ editor, onShowJson }: Pick<PresetFormProps, 'editor' | 'onShowJson'>) {
  return (
    <div className="editor-placeholder">
      {editor.status === 'checking' ? (
        <p className="placeholder">Checking the variant…</p>
      ) : (
        <>
          {/* After a reload there is nothing to undo: the history lives in the page. */}
          <p className="placeholder">
            The variant has errors, so the form cannot be edited.{' '}
            {editor.canUndo ? 'Fix them in the JSON view, or undo your last change.' : 'Fix them in the JSON view.'}
          </p>
          <div className="placeholder-actions">
            <button type="button" className="button" onClick={onShowJson}>
              Show JSON
            </button>
            {editor.canUndo && (
              <button type="button" className="button" onClick={editor.undo}>
                Undo
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function PresetForm({ editor, shipped, onShowJson }: PresetFormProps) {
  const whole = editor.whole;
  const issues = editor.result?.issues ?? [];
  // The hook of the form (the identity's) lives in its section, so this may return early.
  if (whole === null) return <FormBlocked editor={editor} onShowJson={onShowJson} />;

  const section = { editor, whole, issues, info: editor.result?.info ?? null };
  const rest = issues.filter((issue) => !FORM_PATHS.some((path) => under(issue, path)));

  return (
    // Enter in a text field submits nothing.
    <form className="preset-form" onSubmit={(event) => event.preventDefault()}>
      <IdentitySection {...section} shipped={shipped} />
      <BoardSection {...section} />
      <RulesSection {...section} />
      <TurnsSection {...section} />
      <section className="form-section form-note">
        <p className="field-hint">Pieces and the starting position are edited in the JSON view.</p>
        <IssueList issues={rest} />
        <button type="button" className="button" onClick={onShowJson}>
          Open the JSON view
        </button>
      </section>
    </form>
  );
}

interface SectionProps {
  editor: Editor;
  whole: VariantDef;
  /** The engine's description of the variant, for piece names. */
  info: VariantInfo | null;
  issues: readonly ValidationIssue[];
}

function FormSection({ title, issues, children }: { title: string; issues?: readonly ValidationIssue[]; children: ReactNode }) {
  return (
    <section className="form-section">
      <h3 className="form-section-title">{title}</h3>
      {children}
      <IssueList issues={issues ?? []} />
    </section>
  );
}

/* ----------------------------- name and origin ----------------------------- */

function IdentitySection({ editor, whole, issues, shipped }: SectionProps & { shipped: readonly VariantInfo[] }) {
  // The id follows the name until the user writes an id by hand.
  const [idByHand, setIdByHand] = useState(false);
  const baseId = useId();

  const change = (patch: Partial<Identity>) => editor.change((w) => withIdentity(w, patch));
  const changeName = (name: string) => {
    // A name such as "2 fast" gives an id the schema does not allow: the id then stays as it is.
    const slug = slugFor(name);
    change(idByHand || !matchesId(slug) ? { name } : { name, id: slug });
  };
  const changeId = (id: string) => {
    setIdByHand(true);
    change({ id });
  };

  const base = editor.baseId;
  const unknownBase = base !== null && !shipped.some((entry) => entry.id === base) ? base : null;

  return (
    <FormSection title="Name and origin" issues={issuesUnder(issues, 'specVersion', 'author', 'basedOn')}>
      <TextField label="Name" value={whole.name} accepts={nonEmpty} commit={changeName} issues={issuesAt(issues, 'name')} />
      <TextField
        label="Id"
        value={whole.id}
        accepts={matchesId}
        hint="Use lowercase letters, digits and hyphens, starting with a letter."
        commit={changeId}
        issues={issuesAt(issues, 'id')}
      />
      <TextField
        label="Description"
        multiline
        value={whole.description ?? ''}
        commit={(description) => change({ description })}
        issues={issuesAt(issues, 'description')}
      />
      <TextField
        label="Version"
        value={whole.version}
        accepts={nonEmpty}
        commit={(version) => change({ version })}
        issues={issuesAt(issues, 'version')}
      />
      <div className="field-row">
        <label className="field-label" htmlFor={baseId}>
          Based on
        </label>
        <select
          id={baseId}
          className="select"
          value={base ?? ''}
          onChange={(event) => editor.setBase(event.target.value === '' ? null : event.target.value)}
        >
          {shipped.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
          {unknownBase !== null && (
            <option value={unknownBase} disabled>
              {unknownBase}
            </option>
          )}
          <option value="">Nothing: a complete variant</option>
        </select>
        <IssueList issues={issuesAt(issues, 'extends')} showPath={false} />
      </div>
    </FormSection>
  );
}

interface TextFieldProps {
  label: string;
  /** The draft's value. */
  value: string;
  /** Whether the text may go into the draft. Only such text is committed; without it, all text is. */
  accepts?(text: string): boolean;
  /** Shown while the text is not accepted. */
  hint?: string;
  multiline?: boolean;
  issues?: readonly ValidationIssue[];
  commit(text: string): void;
}

/** A text field. Text that is not accepted stays visible until the field is left, then the draft's value returns. */
function TextField({ label, value, accepts, hint, multiline = false, issues = [], commit }: TextFieldProps) {
  const id = useId();
  const hintId = useId();
  const [text, setText] = useFieldText(value);
  const accepted = accepts === undefined || accepts(text);

  const handleChange = (next: string) => {
    setText(next);
    if (accepts === undefined || accepts(next)) commit(next);
  };
  const handleBlur = () => {
    if (!accepted) setText(value);
  };

  const className = accepted ? undefined : 'invalid';
  const describedBy = accepted || hint === undefined ? undefined : hintId;
  const rows = issues.length === 0 ? undefined : `${id}-issues`;

  return (
    <div className="field-row">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          className={`textarea${className === undefined ? '' : ` ${className}`}`}
          value={text}
          aria-invalid={accepted ? undefined : true}
          aria-describedby={describedBy ?? rows}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={handleBlur}
        />
      ) : (
        <input
          id={id}
          type="text"
          className={`input${className === undefined ? '' : ` ${className}`}`}
          value={text}
          autoComplete="off"
          aria-invalid={accepted ? undefined : true}
          aria-describedby={describedBy ?? rows}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={handleBlur}
        />
      )}
      {!accepted && hint !== undefined && (
        <p className="field-hint is-danger" id={hintId}>
          {hint}
        </p>
      )}
      {issues.length > 0 && (
        <div id={rows}>
          <IssueList issues={issues} showPath={false} />
        </div>
      )}
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  /** The draft's value. */
  value: number;
  min: number;
  max: number;
  /** Among a rule's parameters: label and input on one line. */
  inline?: boolean;
  issues?: readonly ValidationIssue[];
  commit(value: number): void;
}

/**
 * A number field. Only a whole number from `min` to `max` is committed; other text is shown in
 * the danger colour with a hint and goes back to the draft's value when the field is left.
 */
function NumberField({ label, value, min, max, inline = false, issues = [], commit }: NumberFieldProps) {
  const id = useId();
  const hintId = useId();
  const [text, setText] = useFieldText(String(value));
  const inRange = (candidate: number | null): candidate is number => candidate !== null && candidate >= min && candidate <= max;
  const accepted = inRange(wholeNumber(text));
  const hint = `Enter a whole number from ${min} to ${max}.`;

  const handleChange = (next: string) => {
    setText(next);
    const parsed = wholeNumber(next);
    if (inRange(parsed)) commit(parsed);
  };
  const handleBlur = () => {
    if (!accepted) setText(String(value));
  };

  const input = (
    <input
      id={id}
      type="number"
      className={`input${accepted ? '' : ' invalid'}${inline ? ' input-number' : ''}`}
      min={min}
      max={max}
      step={1}
      value={text}
      aria-invalid={accepted ? undefined : true}
      aria-describedby={inline || accepted ? undefined : hintId}
      onChange={(event) => handleChange(event.target.value)}
      onBlur={handleBlur}
    />
  );

  if (inline) return (
    <label className={`rule-param${accepted ? '' : ' is-invalid'}`} title={hint}>
      <span>{label}</span>
      {input}
    </label>
  );

  return (
    <div className="field-row">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {input}
      {!accepted && (
        <p className="field-hint is-danger" id={hintId}>
          {hint}
        </p>
      )}
      {issues.length > 0 && (
        <div>
          <IssueList issues={issues} showPath={false} />
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- board ---------------------------------- */

function BoardSection({ editor, whole, issues }: SectionProps) {
  const [minFiles, maxFiles] = BOARD_LIMITS.files;
  const [minRanks, maxRanks] = BOARD_LIMITS.ranks;

  return (
    <FormSection title="Board" issues={issuesUnder(issues, 'board').filter((issue) => !under(issue, 'board.files') && !under(issue, 'board.ranks'))}>
      <NumberField
        label="Files"
        value={whole.board.files}
        min={minFiles}
        max={maxFiles}
        issues={issuesAt(issues, 'board.files')}
        commit={(files) => editor.change((w) => withBoard(w, { files, ranks: w.board.ranks }))}
      />
      <NumberField
        label="Ranks"
        value={whole.board.ranks}
        min={minRanks}
        max={maxRanks}
        issues={issuesAt(issues, 'board.ranks')}
        commit={(ranks) => editor.change((w) => withBoard(w, { files: w.board.files, ranks }))}
      />
      <p className="field-hint field-hint-wide">
        Changing the size can leave pieces off the board. The errors then say which ones: remove them in the JSON view, or undo.
      </p>
    </FormSection>
  );
}

/* ---------------------------------- rules ---------------------------------- */

function RulesSection({ editor, whole, info, issues }: SectionProps) {
  const custom = customRules(whole.rules);

  return (
    <FormSection title="Rules" issues={issuesUnder(issues, 'rules')}>
      <ul className="rule-rows">
        {RULE_PRESETS.map((preset) => (
          <RuleRow key={preset.name} editor={editor} whole={whole} info={info} preset={preset} />
        ))}
      </ul>
      {custom.length > 0 && (
        <div className="custom-rules">
          <p className="field-hint">Rules this form does not know. Edit them in the JSON view.</p>
          <pre className="code">{JSON.stringify(custom, null, 2)}</pre>
        </div>
      )}
    </FormSection>
  );
}

/** What a rule's controls work on. Issues about rules are shown under the whole section. */
interface RuleProps {
  editor: Editor;
  whole: VariantDef;
  /** The engine's description of the variant, for piece names. */
  info: VariantInfo | null;
  preset: RulePreset;
}

function RuleRow({ editor, whole, info, preset }: RuleProps) {
  const id = useId();
  const enabled = ruleEnabled(whole.rules, preset.name);
  const set = (on: boolean) => editor.change((w) => withRule(w, preset, on));

  return (
    <li className="rule-row">
      <label className="rule-toggle" htmlFor={id} title={preset.description}>
        <input id={id} type="checkbox" checked={enabled} onChange={(event) => set(event.target.checked)} />
        <span>{preset.label}</span>
      </label>
      {enabled && preset.params.length > 0 && (
        <div className="rule-params">
          {preset.params.map((param) => (
            <RuleParam key={param.path} editor={editor} whole={whole} info={info} preset={preset} param={param} />
          ))}
        </div>
      )}
    </li>
  );
}

interface RuleParamProps extends RuleProps {
  param: ParamSpec;
}

function RuleParam({ editor, whole, info, preset, param }: RuleParamProps) {
  const value = ruleValues(whole.rules, preset)[param.path];
  // The rule's other parameters stay as they are.
  const commit = (next: unknown) => editor.change((w) => withRule(w, preset, true, { ...ruleValues(w.rules, preset), [param.path]: next }));
  const current = typeof value === 'string' ? value : '';

  switch (param.type) {
    case 'number':
      return (
        <NumberField
          inline
          label={param.label}
          value={typeof value === 'number' ? value : param.min ?? 0}
          min={param.min ?? -Infinity}
          max={param.max ?? Infinity}
          commit={commit}
        />
      );
    case 'boolean':
      return (
        <label className="rule-param" title={param.description}>
          <input type="checkbox" checked={value === true} onChange={(event) => commit(event.target.checked)} />
          <span>{param.label}</span>
        </label>
      );
    case 'enum':
      return (
        <label className="rule-param" title={param.description}>
          <span>{param.label}</span>
          <select className="select" value={current} onChange={(event) => commit(event.target.value)}>
            {(param.options ?? []).map((option) => (
              <option key={option} value={option}>
                {optionLabel(option)}
              </option>
            ))}
          </select>
        </label>
      );
    case 'piece': {
      // The piece types in definition order, named as the engine describes them.
      const names = new Map(info?.pieces.map((piece) => [piece.id, piece.name]) ?? []);
      return (
        <label className="rule-param" title={param.description}>
          <span>{param.label}</span>
          <select className="select" value={current} onChange={(event) => commit(event.target.value)}>
            {Object.keys(whole.pieces).map((type) => (
              <option key={type} value={type}>
                {names.get(type) ?? type}
              </option>
            ))}
          </select>
        </label>
      );
    }
    case 'zone':
      return <ZoneField editor={editor} preset={preset} value={value} />;
  }
}

function ZoneField({ editor, preset, value }: { editor: Editor; preset: RulePreset; value: unknown }) {
  const zone = isZone(value) ? value : null;
  const set = (next: Zone) => editor.change((w) => withRule(w, preset, true, { ...ruleValues(w.rules, preset), '': next }));
  // The form edits a rectangle; any other zone is the author's own, in the JSON.
  if (zone?.type === 'rectangle') return <RectangleZone from={zone.from} to={zone.to} onCommit={set} />;

  return (
    <div className="rule-param-readonly">
      <span className="field-label">Zone</span>
      <code className="code">{JSON.stringify(zone)}</code>
      <span className="field-hint">Edit it in the JSON view.</span>
    </div>
  );
}

function RectangleZone({ from, to, onCommit }: { from: string; to: string; onCommit(zone: Zone): void }) {
  const [fromText, setFromText] = useFieldText(from);
  const [toText, setToText] = useFieldText(to);
  const fromOk = cellName(fromText) !== null;
  const toOk = cellName(toText) !== null;
  // Both cells go into the draft together, once each of them reads as a cell.
  const commit = (nextFrom: string, nextTo: string) => {
    const first = cellName(nextFrom);
    const last = cellName(nextTo);
    if (first !== null && last !== null) onCommit({ type: 'rectangle', from: first, to: last });
  };

  return (
    <div className="rule-param">
      <span className="field-label">Zone</span>
      <label className="field">
        <span>From</span>
        <input
          type="text"
          className={`input input-cell${fromOk ? '' : ' invalid'}`}
          autoComplete="off"
          value={fromText}
          aria-invalid={fromOk ? undefined : true}
          onChange={(event) => {
            setFromText(event.target.value);
            commit(event.target.value, toText);
          }}
          onBlur={() => {
            if (!fromOk) setFromText(from);
          }}
        />
      </label>
      <label className="field">
        <span>To</span>
        <input
          type="text"
          className={`input input-cell${toOk ? '' : ' invalid'}`}
          autoComplete="off"
          value={toText}
          aria-invalid={toOk ? undefined : true}
          onChange={(event) => {
            setToText(event.target.value);
            commit(fromText, event.target.value);
          }}
          onBlur={() => {
            if (!toOk) setToText(to);
          }}
        />
      </label>
    </div>
  );
}

/* ---------------------------------- turns ---------------------------------- */

function TurnsSection(props: SectionProps) {
  const { issues } = props;
  return (
    <FormSection title="Turns" issues={issuesAt(issues, 'turn')}>
      {TURN_PARAMS.map((param) => (
        <TurnField key={param.path} {...props} param={param} />
      ))}
    </FormSection>
  );
}

interface TurnFieldProps extends SectionProps {
  param: TurnParam;
}

function TurnField({ editor, whole, issues, param }: TurnFieldProps) {
  const id = useId();
  const value = turnParamValue(whole, param);
  const commit = (next: number | boolean | string) => editor.change((w) => withTurn(w, param.path as TurnKey, next));
  const fieldIssues = issuesAt(issues, `turn.${param.path}`);
  const notes = fieldIssues.length === 0 ? null : (
    <div>
      <IssueList issues={fieldIssues} showPath={false} />
    </div>
  );

  switch (param.type) {
    case 'number':
      return (
        <NumberField
          label={param.label}
          value={typeof value === 'number' ? value : Number(param.default)}
          min={param.min ?? -Infinity}
          max={param.max ?? Infinity}
          issues={fieldIssues}
          commit={commit}
        />
      );
    case 'boolean':
      return (
        <div className="field-row">
          <label className="field-label" htmlFor={id}>
            {param.label}
          </label>
          <input id={id} type="checkbox" checked={value === true} onChange={(event) => commit(event.target.checked)} />
          {notes}
        </div>
      );
    case 'enum':
      return (
        <div className="field-row">
          <label className="field-label" htmlFor={id}>
            {param.label}
          </label>
          <select
            id={id}
            className="select"
            value={typeof value === 'string' ? value : ''}
            onChange={(event) => commit(event.target.value)}
          >
            {(param.options ?? []).map((option) => (
              <option key={option} value={option}>
                {optionLabel(option)}
              </option>
            ))}
          </select>
          {notes}
        </div>
      );
    default:
      return null;
  }
}
