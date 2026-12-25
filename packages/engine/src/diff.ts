/**
 * "Edit the whole, save the difference": the smallest child of a base variant that means the
 * same as a resolved definition. Used by the editor when it saves.
 */
import { cellName, expandCellRange, parseCell } from './cells';
import type { VariantDef } from './schema';

export interface VariantIdentity {
  id: string;
  name: string;
  description?: string;
  version?: string;
}

/** Piece type → cells. */
type Placements = Map<string, Set<string>>;

const PIECE_KEYS = ['name', 'symbol', 'value', 'royal', 'move', 'promote', 'abilities'] as const;
const TURN_KEYS = ['movesPerTurn', 'pass', 'samePieceTwice'] as const;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((item) => b.includes(item));

function flip(name: string, ranks: number): string {
  const cell = parseCell(name)!;
  return cellName(cell.file, ranks - 1 - cell.rank);
}

/** Where a side's pieces stand, with `mirror` followed. */
export function resolvedSetup(def: VariantDef, sideId: string): Placements {
  const out: Placements = new Map();
  const walk = (id: string, flipped: boolean): void => {
    const setup = def.setup[id];
    if (!setup) return;
    const { mirror, ...placements } = setup;
    if (mirror !== undefined) {
      walk(mirror, !flipped);
      return;
    }
    for (const [type, specs] of Object.entries(placements)) {
      for (const spec of specs) {
        for (const name of expandCellRange(spec)) {
          let cells = out.get(type);
          if (!cells) out.set(type, (cells = new Set()));
          cells.add(flipped ? flip(name, def.board.ranks) : name);
        }
      }
    }
  };
  walk(sideId, false);
  return out;
}

/** Cells as short specs: a run of three or more on one rank becomes a range. */
export function compactCells(cells: Iterable<string>): string[] {
  const parsed = [...new Set(cells)]
    .map((name) => {
      const cell = parseCell(name);
      return cell === null ? null : { file: cell.file, rank: cell.rank, name };
    })
    .filter((cell): cell is { file: number; rank: number; name: string } => cell !== null)
    .sort((a, b) => a.rank - b.rank || a.file - b.file);
  const out: string[] = [];
  for (let i = 0; i < parsed.length; ) {
    let j = i;
    while (
      j + 1 < parsed.length &&
      parsed[j + 1]!.rank === parsed[i]!.rank &&
      parsed[j + 1]!.file === parsed[j]!.file + 1
    ) {
      j++;
    }
    if (j - i >= 2) out.push(`${parsed[i]!.name}..${parsed[j]!.name}`);
    else for (let k = i; k <= j; k++) out.push(parsed[k]!.name);
    i = j + 1;
  }
  return out;
}

function samePlacements(a: Placements, b: Placements): boolean {
  if (a.size !== b.size) return false;
  for (const [type, cells] of a) {
    const other = b.get(type);
    if (!other || !sameSet([...cells], [...other])) return false;
  }
  return true;
}

/**
 * The smallest variant that `extends` the base and resolves to exactly `next`.
 * Objects keep only the keys that differ; arrays are written in full; a `null` removes a key.
 */
export function thinVariant(
  base: VariantDef,
  next: VariantDef,
  identity: VariantIdentity,
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    specVersion: 1,
    id: identity.id,
    version: identity.version ?? next.version,
    name: identity.name,
    ...(identity.description ? { description: identity.description } : {}),
    extends: base.id,
    basedOn: { id: base.id, version: base.version },
  };

  const board: Record<string, unknown> = {};
  if (base.board.files !== next.board.files) board.files = next.board.files;
  if (base.board.ranks !== next.board.ranks) board.ranks = next.board.ranks;
  const modifiers: Record<string, unknown> = {};
  for (const [name, cells] of Object.entries(next.board.modifiers)) {
    if (!sameSet(cells, base.board.modifiers[name] ?? [])) modifiers[name] = compactCells(cells);
  }
  for (const name of Object.keys(base.board.modifiers)) {
    if (!(name in next.board.modifiers)) modifiers[name] = null;
  }
  if (Object.keys(modifiers).length > 0) board.modifiers = modifiers;
  if (Object.keys(board).length > 0) out.board = board;

  if (!same(base.sides, next.sides)) out.sides = next.sides;
  if (!same(base.turnOrder, next.turnOrder)) out.turnOrder = next.turnOrder;
  if (!same(base.teams, next.teams)) out.teams = next.teams;

  const pieces: Record<string, unknown> = {};
  for (const [id, piece] of Object.entries(next.pieces)) {
    const before = base.pieces[id];
    if (!before) {
      pieces[id] = piece;
      continue;
    }
    const changed: Record<string, unknown> = {};
    for (const key of PIECE_KEYS) {
      if (!same(before[key], piece[key])) changed[key] = piece[key];
    }
    if (Object.keys(changed).length > 0) pieces[id] = changed;
  }
  for (const id of Object.keys(base.pieces)) {
    if (!(id in next.pieces)) pieces[id] = null;
  }
  if (Object.keys(pieces).length > 0) out.pieces = pieces;

  const setup: Record<string, unknown> = {};
  for (const side of next.sides) {
    const own = next.setup[side.id];
    if (!own) continue;
    // A side mirrored exactly as in the base follows the other side; nothing to store.
    if (own.mirror !== undefined && own.mirror === base.setup[side.id]?.mirror) continue;
    const mine = resolvedSetup(next, side.id);
    const before = resolvedSetup(base, side.id);
    if (samePlacements(mine, before)) continue;
    if (own.mirror !== undefined) {
      setup[side.id] = { mirror: own.mirror };
      continue;
    }
    const entry: Record<string, unknown> = {};
    if (base.setup[side.id]?.mirror !== undefined) entry.mirror = null;
    for (const [type, cells] of mine) {
      const old = before.get(type);
      if (!old || !sameSet([...cells], [...old])) entry[type] = compactCells(cells);
    }
    for (const type of before.keys()) {
      if (!mine.has(type)) entry[type] = null;
    }
    setup[side.id] = entry;
  }
  if (Object.keys(setup).length > 0) out.setup = setup;

  const turn: Record<string, unknown> = {};
  for (const key of TURN_KEYS) {
    if (base.turn[key] !== next.turn[key]) turn[key] = next.turn[key];
  }
  if (Object.keys(turn).length > 0) out.turn = turn;

  if (!same(base.rules, next.rules)) out.rules = next.rules;
  if (!same(base.triggers, next.triggers)) out.triggers = next.triggers;
  return out;
}
