/**
 * Validating compile for the editor: errors with suggestions, lint notices, rule cards and a few
 * facts about the starting position. Never throws for bad data.
 */
import { variantCards } from './cards';
import type { Card } from './cards';
import { VariantError, compileVariant } from './compile';
import type { Issue } from './compile';
import { createGame } from './game';
import { lintVariant } from './lint';
import type { VariantDef } from './schema';
import type { Result } from './types';
import { describeVariant, type VariantInfo } from './view';

export interface ValidationIssue extends Issue {
  /** A hint such as `Did you mean "winOnChecks"?`. */
  suggestion?: string;
}

export interface ValidationFacts {
  files: number;
  ranks: number;
  pieceTypes: number;
  sideToMove: string;
  /** Legal moves of the side that starts. Zero means the game is over at once. */
  legalMoves: number;
  resultAtStart: Result | null;
}

export interface Validation {
  ok: boolean;
  issues: ValidationIssue[];
  /** The resolved definition (with `extends` applied), once the data is valid. */
  resolved: VariantDef | null;
  /** The variant as the play app describes it (sides, pieces, cards), once the data is valid. */
  info: VariantInfo | null;
  cards: Card[] | null;
  facts: ValidationFacts | null;
}

/** Keys an author may write, for "did you mean" suggestions on unknown keys. */
const KNOWN_KEYS: [RegExp, string[]][] = [
  [
    /^$/,
    ['specVersion', 'id', 'version', 'name', 'description', 'author', 'extends', 'basedOn', 'board', 'sides', 'turnOrder',
      'teams', 'pieces', 'setup', 'turn', 'rules', 'triggers'],
  ],
  [/^board$/, ['geometry', 'files', 'ranks', 'modifiers']],
  [/^turn$/, ['movesPerTurn', 'pass', 'samePieceTwice']],
  [/^pieces\.[^.]+$/, ['name', 'symbol', 'value', 'royal', 'move', 'promote', 'abilities']],
  [/^pieces\.[^.]+\.promote$/, ['zone', 'to', 'optional']],
  [/^pieces\.[^.]+\.move\[\d+\]$/, ['type', 'directions', 'distance', 'captures', 'onlyIfNeverMoved', 'jumpOver', 'offsets']],
  [/^pieces\.[^.]+\.abilities\[\d+\]$/, ['id', 'name', 'type', 'into', 'uses']],
];

const RULE_NAMES = [
  'royal-safety',
  'castling',
  'en-passant',
  'fifty-move',
  'threefold-repetition',
  'reserve-pool',
  'mines',
  'winOnChecks',
  'kingOfTheHill',
  'stalemate',
];

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length]!;
}

/** The closest known name, or undefined when nothing is close enough. */
export function nearest(name: string, candidates: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const candidate of candidates) {
    const d = editDistance(name.toLowerCase(), candidate.toLowerCase());
    if (d < bestDistance) {
      bestDistance = d;
      best = candidate;
    }
  }
  return best !== undefined && bestDistance <= Math.max(2, Math.floor(name.length / 2)) ? best : undefined;
}

function explain(issue: Issue, raw: unknown): ValidationIssue {
  const out: ValidationIssue = { ...issue };
  const unknown = /Unrecognized key: "([^"]+)"/.exec(issue.message);
  if (unknown) {
    const keys = KNOWN_KEYS.find(([pattern]) => pattern.test(issue.path ?? ''))?.[1];
    const near = keys ? nearest(unknown[1]!, keys) : undefined;
    if (near) out.suggestion = `Did you mean "${near}"?`;
  }
  const rule = /^rules\[(\d+)\]$/.exec(issue.path ?? '');
  if (rule && typeof raw === 'object' && raw !== null) {
    const value = (raw as { rules?: unknown[] }).rules?.[Number(rule[1])];
    const name =
      typeof value === 'string' ? value : value && typeof value === 'object' ? Object.keys(value)[0] : undefined;
    if (name) {
      out.message = `Unknown rule "${name}".`;
      const near = nearest(name, RULE_NAMES);
      if (near) out.suggestion = `Did you mean "${near}"?`;
    }
  }
  // Schema messages name the types involved; an author needs to know only what to do.
  if (/received undefined/.test(out.message)) out.message = 'This part is missing.';
  else if (/^Invalid input/.test(out.message)) out.message = 'This value is not valid here.';
  return out;
}

/** Compiles, lints and describes variant data. Invalid data yields errors instead of an exception. */
export function validateVariant(
  raw: unknown,
  opts: { resolve?: (id: string) => unknown } = {},
): Validation {
  let variant;
  try {
    variant = compileVariant(raw, opts);
  } catch (error) {
    if (!(error instanceof VariantError)) throw error;
    return { ok: false, issues: error.issues.map((issue) => explain(issue, raw)), resolved: null, info: null, cards: null, facts: null };
  }
  const game = createGame(variant);
  const issues: ValidationIssue[] = lintVariant(variant).map((issue) => ({ ...issue }));
  // Only an editor knows other variants (through `resolve`); there, a shipped id is a mistake waiting to happen.
  const withSameId = opts.resolve?.(variant.id);
  if (variant.def.extends !== undefined && typeof withSameId === 'object' && withSameId !== null && (withSameId as { id?: unknown }).id === variant.id) {
    issues.push({
      level: 'warning',
      path: 'id',
      message: `"${variant.id}" is the id of a shipped variant. A saved variant with this id is easy to mix up with it.`,
    });
  }
  return {
    ok: true,
    issues,
    resolved: variant.def,
    info: describeVariant(variant),
    cards: variantCards(variant.def),
    facts: {
      files: variant.files,
      ranks: variant.ranks,
      pieceTypes: variant.pieceOrder.length,
      sideToMove: game.pos.sideToMove,
      legalMoves: game.legal.length,
      resultAtStart: game.result,
    },
  };
}

/** A standalone copy: `extends` resolved, so the definition needs no base variant (share links). */
export function flattenVariant(raw: unknown, opts: { resolve?: (id: string) => unknown } = {}): VariantDef {
  const { extends: _extends, ...rest } = compileVariant(raw, opts).def;
  return rest;
}
