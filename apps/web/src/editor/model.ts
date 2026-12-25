/**
 * The editor's data model and the pure functions around it. The draft is the variant as its
 * author writes it: a thin child of a shipped variant (`extends`), or a complete variant.
 *
 * This is the one place in the UI that calls engine code: the authoring helpers in
 * `@chesslike/engine` (`thinVariant`), which are pure functions over plain data. Compiling,
 * validating and playing still happen in the Worker.
 */
import { thinVariant } from '@chesslike/engine';
import type { VariantDef } from '@chesslike/engine';
import { sameVariant } from './library';

/** Resolved definitions of the shipped variants by id: what a draft may extend. */
export type Bases = Record<string, VariantDef>;

/** Keys of a draft that say what it is, not how it plays. */
const IDENTITY_KEYS = new Set(['specVersion', 'id', 'version', 'name', 'description', 'author', 'extends', 'basedOn']);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The shipped variant a draft extends, or null for a complete variant. */
export function baseIdOf(draft: Record<string, unknown>): string | null {
  return typeof draft.extends === 'string' ? draft.extends : null;
}

/** The base of a draft when it is one the editor knows. */
export function baseOf(draft: Record<string, unknown>, bases: Bases): VariantDef | null {
  const id = baseIdOf(draft);
  return id === null ? null : (bases[id] ?? null);
}

/** A definition that needs no base variant. */
export function standalone(whole: VariantDef): Record<string, unknown> {
  const { extends: _extends, basedOn: _basedOn, ...rest } = whole;
  return rest;
}

/**
 * The draft that stores a whole definition: the difference from the base, or the whole
 * itself when there is none. Inverse of what the engine does when it compiles the draft.
 */
export function write(base: VariantDef | null, whole: VariantDef): Record<string, unknown> {
  if (base === null) return standalone(whole);
  const { id, name, version, description } = whole;
  return thinVariant(base, whole, { id, name, version, ...(description !== undefined ? { description } : {}) });
}

/** The draft as the JSON view shows it. */
export function pretty(draft: Record<string, unknown>): string {
  return `${JSON.stringify(draft, null, 2)}\n`;
}

export function parseJson(text: string): { draft: Record<string, unknown> } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  return isRecord(parsed) ? { draft: parsed } : { error: 'A variant must be a JSON object.' };
}

/** True when a draft extends a base and changes nothing about it. */
export function isUnchanged(draft: Record<string, unknown>): boolean {
  return baseIdOf(draft) !== null && Object.keys(draft).every((key) => IDENTITY_KEYS.has(key));
}
