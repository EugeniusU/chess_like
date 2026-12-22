/** Positions: a serializable snapshot of a game at one moment. */
import type { CompiledVariant } from './compile';
import type { Move, Piece } from './types';

/** Pieces in hand per side: side id → piece type → count. */
export type Hands = Record<string, Record<string, number>>;

export interface Position {
  /** The compiled variant. The only non-serializable part of a position. */
  v: CompiledVariant;
  cells: (Piece | null)[];
  /** Cell modifiers that can change during a game (mines); null when the variant has none. */
  mods: (string[] | null)[] | null;
  hands: Hands | null;
  sideToMove: string;
  /** Index of the side to move in the turn order. */
  turnPos: number;
  /** Moves the side still has in this turn. */
  movesLeft: number;
  /** Pieces that already moved in this turn (for `samePieceTwice: false`). */
  movedThisTurn: number[];
  /** En-passant target cell for the next move only. */
  ep: number | null;
  /** Plies without a capture, a pawn-type move, a drop or an ability. */
  halfmove: number;
  /** Checks given per side (for `winOnChecks`). */
  checks: Record<string, number>;
  lastMove: Move | null;
  lastMoveSide: string | null;
  /** Ply of the last irreversible move; repetition search stops here. */
  irreversiblePly: number;
  ply: number;
  nextId: number;
}

export function makePiece(
  v: CompiledVariant,
  id: number,
  type: string,
  side: string,
  hasMoved: boolean,
): Piece {
  const piece: Piece = { id, type, side, hasMoved };
  const abilities = v.pieces.get(type)?.abilities;
  if (abilities && abilities.length > 0) {
    piece.uses = Object.fromEntries(abilities.map((a) => [a.id, a.uses]));
  }
  return piece;
}

export function createPosition(v: CompiledVariant): Position {
  const cells: (Piece | null)[] = new Array(v.size).fill(null);
  let nextId = 0;
  for (const s of v.setup) cells[s.cell] = makePiece(v, nextId++, s.type, s.side, false);
  return {
    v,
    cells,
    mods: v.initialMods ? v.initialMods.map((m) => (m ? [...m] : null)) : null,
    hands: v.rule.reservePool ? Object.fromEntries(v.sides.map((s) => [s.id, {}])) : null,
    sideToMove: v.turnOrder[0]!,
    turnPos: 0,
    movesLeft: v.turn.movesPerTurn,
    movedThisTurn: [],
    ep: null,
    halfmove: 0,
    checks: Object.fromEntries(v.sides.map((s) => [s.id, 0])),
    lastMove: null,
    lastMoveSide: null,
    irreversiblePly: 0,
    ply: 0,
    nextId,
  };
}

export function royalCells(pos: Position, side: string): number[] {
  const out: number[] = [];
  const royal = pos.v.royalTypes;
  const cells = pos.cells;
  for (let i = 0; i < cells.length; i++) {
    const p = cells[i] ?? null;
    if (p !== null && p.side === side && royal.has(p.type)) out.push(i);
  }
  return out;
}

export function cellHasMod(pos: Position, cell: number, name: string): boolean {
  const mods = pos.mods?.[cell];
  return mods !== null && mods !== undefined && mods.includes(name);
}

/** True when the two sides are not in the same team. */
export function isEnemy(v: CompiledVariant, a: string, b: string): boolean {
  return v.teamOf[a] !== v.teamOf[b];
}
