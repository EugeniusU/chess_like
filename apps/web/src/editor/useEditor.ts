/**
 * The editor's state. One draft is seen three ways: the preset form and the rule cards read
 * the whole (resolved) definition; the JSON view is the draft itself. A form change edits the
 * whole and writes it back as the difference from the base; a JSON change replaces the draft,
 * and the whole follows once the engine has validated it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Validation, VariantDef } from '@chesslike/engine';
import { flattenDraft, startGame, validateDraft } from './engine';
import { draftFor, getLibraryEntry, loadDraft, sameVariant, saveDraft, saveToLibrary, type DraftSnapshot, type LibraryEntry } from './library';
import { baseIdOf, baseOf, isUnchanged, parseJson, pretty, write, type Bases } from './model';
import { encodeShare, shareUrl } from './share';
import type { SeatSpec } from '../protocol';

/** A moment in the editor's history: the draft and the JSON text as it was. */
export interface Snapshot {
  draft: Record<string, unknown>;
  /** The JSON text while the user typed it; null when it is the draft's canonical text. */
  text: string | null;
}

export interface Model extends Snapshot {
  /** Why the JSON text is not a variant; null when it parses. */
  jsonError: string | null;
  /**
   * The whole definition behind the draft: what the form shows and edits. Null until the
   * engine validated the draft, and after a change that broke it.
   */
  whole: VariantDef | null;
  past: Snapshot[];
  future: Snapshot[];
}

export type Action =
  | { type: 'load'; draft: Record<string, unknown>; text: string | null }
  | { type: 'json'; text: string }
  | { type: 'change'; edit: (whole: VariantDef) => VariantDef }
  | { type: 'base'; baseId: string | null }
  | { type: 'validated'; draft: Record<string, unknown>; result: Validation }
  | { type: 'undo' }
  | { type: 'redo' };

const HISTORY_LIMIT = 100;
/** How long the engine waits after the last keystroke in the JSON view. */
const TYPING_PAUSE_MS = 250;

/** The model at one snapshot, with nothing checked and nothing to undo. */
export const fresh = (snapshot: Snapshot): Model => ({ ...snapshot, jsonError: null, whole: null, past: [], future: [] });

/** No draft yet: the editor starts one as soon as it knows the shipped variants. */
export const NO_DRAFT: Model = fresh({ draft: {}, text: null });

/**
 * The model as a stored draft left it. The text may be unfinished: its last parse error is part
 * of what the JSON view shows, and must be back with it.
 */
export function restored(snapshot: DraftSnapshot): Model {
  const model = fresh({ draft: snapshot.draft, text: null });
  if (snapshot.text === null) return model;
  const parsed = parseJson(snapshot.text);
  if ('error' in parsed) return { ...model, text: snapshot.text, jsonError: parsed.error };
  // The text is the newer of the two when they disagree.
  return sameVariant(parsed.draft, snapshot.draft) ? { ...model, text: snapshot.text } : fresh({ draft: parsed.draft, text: snapshot.text });
}

const snapshot = (m: Model): Snapshot => ({ draft: m.draft, text: m.text });

/** A new present; the old one is kept for undo. */
function move(model: Model, next: Snapshot & { whole: VariantDef | null }): Model {
  return { ...next, jsonError: null, past: [...model.past.slice(1 - HISTORY_LIMIT), snapshot(model)], future: [] };
}

/** The one step of the model. Pure: the same model and action always give the same next model. */
export function step(model: Model, action: Action, bases: Bases): Model {
  switch (action.type) {
    case 'load':
      return move(model, { draft: action.draft, text: action.text, whole: null });
    case 'json': {
      if (action.text === model.text) return model;
      const parsed = parseJson(action.text);
      if ('error' in parsed) return { ...model, text: action.text, jsonError: parsed.error };
      // Formatting alone changed: the whole stays.
      if (sameVariant(parsed.draft, model.draft)) return { ...model, text: action.text, jsonError: null };
      return move(model, { draft: parsed.draft, text: action.text, whole: null });
    }
    case 'change': {
      if (model.whole === null) return model;
      const base = baseOf(model.draft, bases);
      // A base the editor does not know cannot be written against.
      if (baseIdOf(model.draft) !== null && base === null) return model;
      const whole = action.edit(model.whole);
      return move(model, { draft: write(base, whole), text: null, whole });
    }
    case 'base': {
      if (model.whole === null || action.baseId === baseIdOf(model.draft)) return model;
      const base = action.baseId === null ? null : (bases[action.baseId] ?? null);
      if (action.baseId !== null && base === null) return model;
      return move(model, { draft: write(base, model.whole), text: null, whole: model.whole });
    }
    case 'validated':
      if (action.draft !== model.draft) return model;
      return { ...model, whole: action.result.ok ? action.result.resolved : null };
    case 'undo': {
      const previous = model.past[model.past.length - 1];
      if (previous === undefined) return model;
      return { ...fresh(previous), past: model.past.slice(0, -1), future: [snapshot(model), ...model.future] };
    }
    case 'redo': {
      const [next, ...rest] = model.future;
      if (next === undefined) return model;
      return { ...fresh(next), past: [...model.past, snapshot(model)], future: rest };
    }
  }
}

function failedValidation(error: unknown): Validation {
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, issues: [{ level: 'error', message: `The engine could not check the variant: ${message}` }], resolved: null, info: null, cards: null, facts: null };
}

export type SaveOutcome =
  | { status: 'saved'; entry: LibraryEntry }
  | { status: 'unchanged'; entry: LibraryEntry }
  | { status: 'not-valid' }
  | { status: 'no-storage' };

export interface Editor {
  /** False until the shipped variants arrived: the editor writes drafts against them. */
  ready: boolean;
  draft: Record<string, unknown>;
  /** The shipped variant the draft extends; null for a complete variant. */
  baseId: string | null;
  /** The JSON view's text. */
  text: string;
  jsonError: string | null;
  /** The whole definition the form shows and edits; null when there is none. */
  whole: VariantDef | null;
  /** The engine's verdict on the current draft; null while it is being checked or the JSON does not parse. */
  result: Validation | null;
  status: 'checking' | 'valid' | 'invalid';
  /** The draft extends a base and changes nothing about it. */
  unchanged: boolean;
  canUndo: boolean;
  canRedo: boolean;
  /** Replaces the draft (a file, a share link, a saved variant). The text is the JSON as it came, if it should be kept. */
  load(draft: Record<string, unknown>, text?: string | null): void;
  /** A new variant that extends a shipped variant and changes nothing yet. */
  startFrom(baseId: string): void;
  /** A keystroke in the JSON view. */
  editJson(text: string): void;
  /** A change to the whole definition; it is written back as the difference from the base. */
  change(edit: (whole: VariantDef) => VariantDef): void;
  /** Keeps the rules, stores the draft against another base (or as a complete variant for null). */
  setBase(baseId: string | null): void;
  undo(): void;
  redo(): void;
  /** The engine's verdict on the draft there is now (after the typing pause); null when the JSON does not parse. */
  whenValidated(): Promise<Validation | null>;
  save(): Promise<SaveOutcome>;
  /** A link that opens the variant anywhere. Rejects when the draft is not valid. */
  share(): Promise<string>;
  /** Starts a game on the draft. False when the draft is not valid. */
  play(seats: Record<string, SeatSpec>): Promise<boolean>;
}

export function useEditor(bases: Bases): Editor {
  const ready = Object.keys(bases).length > 0;
  const [model, setModel] = useState<Model>(() => {
    const saved = loadDraft();
    return saved === null ? NO_DRAFT : restored(saved);
  });
  /** The verdict that came in last, with the draft it is about. */
  const [checked, setChecked] = useState<{ draft: Record<string, unknown>; result: Validation } | null>(null);

  modelRef.current = model;

  // The validation asked for last; a draft is never checked twice.
  const flight = useRef<{ draft: Record<string, unknown>; promise: Promise<Validation> } | null>(null);

  const check = useCallback(
    (draft: Record<string, unknown>): Promise<Validation> => {
      if (flight.current?.draft === draft) return flight.current.promise;
      const promise = validateDraft(draft).catch(failedValidation);
      flight.current = { draft, promise };
      void promise.then((result) => {
        setChecked({ draft, result });
        setModel((m) => step(m, { type: 'validated', draft, result }, bases));
      });
      return promise;
    },
    [bases],
  );

  // Every new draft is checked at once; while the user types JSON, after a short pause.
  const typing = model.text !== null;
  useEffect(() => {
    const { draft } = model;
    if (draft === NO_DRAFT.draft) return;
    const timer = setTimeout(() => void check(draft), typing ? TYPING_PAUSE_MS : 0);
    return () => clearTimeout(timer);
  }, [model.draft, typing, check]);

  // A first draft once there is something to extend.
  const booted = useRef(false);
  useEffect(() => {
    if (!ready || booted.current) return;
    booted.current = true;
    setModel((m) => (m.draft === NO_DRAFT.draft ? fresh({ draft: draftFor('classic', bases.classic?.name ?? 'variant'), text: null }) : m));
  }, [ready, bases]);

  // The working draft survives a reload.
  const { draft, text } = model;
  useEffect(() => {
    if (ready && draft !== NO_DRAFT.draft) saveDraft({ draft, text });
  }, [ready, draft, text]);

  const dispatch = useCallback(
    (action: Action) => setModel((m) => step(m, action, bases)),
    [bases],
  );

  const load = useCallback(
    (next: Record<string, unknown>, nextText: string | null = null) => dispatch({ type: 'load', draft: next, text: nextText }),
    [dispatch],
  );
  const startFrom = useCallback(
    (baseId: string) => load(draftFor(baseId, bases[baseId]?.name ?? 'variant')),
    [load, bases],
  );
  const editJson = useCallback((nextText: string) => dispatch({ type: 'json', text: nextText }), [dispatch]);
  const change = useCallback(
    (edit: (whole: VariantDef) => VariantDef) => dispatch({ type: 'change', edit }),
    [dispatch],
  );
  const setBase = useCallback((baseId: string | null) => dispatch({ type: 'base', baseId }), [dispatch]);
  const undo = useCallback(() => dispatch({ type: 'undo' }), [dispatch]);
  const redo = useCallback(() => dispatch({ type: 'redo' }), [dispatch]);

  const whenValidated = useCallback(async (): Promise<Validation | null> => {
    const current = modelRef.current;
    return current.jsonError !== null ? null : check(current.draft);
  }, [check]);

  const save = useCallback(async (): Promise<SaveOutcome> => {
    const { draft: current } = modelRef.current;
    const verdict = await whenValidated();
    if (verdict === null || !verdict.ok) return { status: 'not-valid' };
    const saved = getLibraryEntry(current.id);
    if (saved !== null && sameVariant(saved.def, current)) return { status: 'unchanged', entry: saved };
    const entry = saveToLibrary(current);
    return entry === null ? { status: 'no-storage' } : { status: 'saved', entry };
  }, [whenValidated]);

  const share = useCallback(async (): Promise<string> => {
    const { draft: current } = modelRef.current;
    const verdict = await whenValidated();
    if (verdict === null || !verdict.ok) throw new Error('Fix the errors before sharing.');
    return shareUrl(await encodeShare(await flattenDraft(current)));
  }, [whenValidated]);

  const play = useCallback(
    async (seats: Record<string, SeatSpec>): Promise<boolean> => {
      const { draft: current } = modelRef.current;
      const verdict = await whenValidated();
      if (verdict === null || !verdict.ok) return false;
      startGame({ draft: current }, seats);
      return true;
    },
    [whenValidated],
  );

  const result = checked !== null && checked.draft === model.draft ? checked.result : null;
  const jsonError = model.jsonError;
  const status: Editor['status'] =
    jsonError !== null || result?.ok === false ? 'invalid' : result === null ? 'checking' : 'valid';

  return {
    ready,
    draft: model.draft,
    baseId: baseIdOf(model.draft),
    text: model.text ?? pretty(model.draft),
    jsonError,
    whole: model.whole,
    result,
    status,
    unchanged: isUnchanged(model.draft),
    canUndo: model.past.length > 0,
    canRedo: model.future.length > 0,
    load,
    startFrom,
    editJson,
    change,
    setBase,
    undo,
    redo,
    whenValidated,
    save,
    share,
    play,
  };
}

/** Read by callbacks that run after a render. */
const modelRef: { current: Model } = { current: NO_DRAFT };
