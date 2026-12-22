/**
 * Game level: a position plus persistent history. Everything that needs the past (repetition,
 * undo, replay, saving) lives here; the position-level functions stay history-free.
 */
import { parseFen, toFen } from './fen';
import { legalMoves } from './moves';
import { moveToNotation } from './notation';
import { resolve } from './outcome';
import { applyMove } from './apply';
import { createPosition, royalCells, type Position } from './state';
import type { CompiledVariant } from './compile';
import { describeMove, sameMove, type GameEvent, type Move, type Result } from './types';

export interface GameState {
  pos: Position;
  prev: GameState | null;
  move: Move | null;
  notation: string | null;
  events: GameEvent[];
  ply: number;
  /** Legal moves in this position. */
  legal: Move[];
  result: Result | null;
  /** Position key at the start of a turn, when the variant counts repetitions. */
  key: string | null;
}

/** Which castlings are still available: side index and rook file per never-moved pair. */
function castlingKey(pos: Position): string {
  const v = pos.v;
  const rookType = v.rule.castling!.rook;
  const out: string[] = [];
  for (const side of v.sides) {
    const kingCell = royalCells(pos, side.id).find((cell) => pos.cells[cell]?.hasMoved === false);
    if (kingCell === undefined) continue;
    const rank = Math.floor(kingCell / v.files);
    pos.cells.forEach((piece, cell) => {
      if (piece === null || piece.side !== side.id || piece.type !== rookType || piece.hasMoved) return;
      if (Math.floor(cell / v.files) === rank && Math.abs((cell % v.files) - (kingCell % v.files)) >= 3) {
        out.push(`${side.index}${cell % v.files}`);
      }
    });
  }
  return out.join('.');
}

/** Everything about a position that matters for repetition, as one string. */
export function positionKey(pos: Position, legal?: Move[]): string {
  const v = pos.v;
  const parts: string[] = [];
  for (const piece of pos.cells) {
    if (piece === null) {
      parts.push('.');
      continue;
    }
    let s = `${v.side.get(piece.side)!.index}${v.pieceOrder.indexOf(piece.type)}`;
    if (piece.baseType !== undefined) s += `p${v.pieceOrder.indexOf(piece.baseType)}`;
    // "Moved" flags matter only where they change legal moves.
    if (v.pieces.get(piece.type)?.hasNeverMovedPattern) s += piece.hasMoved ? 1 : 0;
    parts.push(s);
  }
  if (v.rule.castling) parts.push(`c${castlingKey(pos)}`);
  if (pos.hands) {
    for (const side of v.sides) {
      const hand = pos.hands[side.id]!;
      parts.push(`h${v.pieceOrder.map((type) => hand[type] ?? 0).join('.')}`);
    }
  }
  parts.push(pos.sideToMove, String(pos.movesLeft));
  if (pos.ep !== null && (legal === undefined || legal.some((m) => m.kind === 'move' && m.ep === true))) {
    parts.push(`ep${pos.ep}`);
  }
  if (pos.mods) {
    pos.mods.forEach((mods, cell) => {
      if (mods) parts.push(`m${cell}:${mods.join('+')}`);
    });
  }
  return parts.join(',');
}

export function createGame(v: CompiledVariant, opts: { fen?: string } = {}): GameState {
  const pos = opts.fen ? parseFen(v, opts.fen) : createPosition(v);
  const legal = legalMoves(pos);
  const state: GameState = {
    pos,
    prev: null,
    move: null,
    notation: null,
    events: [],
    ply: 0,
    legal,
    result: null,
    key: null,
  };
  state.result = resolve(pos, legal);
  state.key = v.rule.threefold ? positionKey(pos, legal) : null;
  return state;
}

function step(state: GameState, move: Move): GameState {
  const notation = moveToNotation(state.pos, move);
  const { pos, events } = applyMove(state.pos, move);
  const legal = legalMoves(pos);
  let result = resolve(pos, legal);
  const v = pos.v;
  let key: string | null = null;
  if (v.rule.threefold) {
    key = pos.movesLeft === v.turn.movesPerTurn ? positionKey(pos, legal) : null;
    if (result === null && key !== null) {
      let seen = 0;
      for (let s: GameState | null = state; s; s = s.prev) {
        if (s.pos.ply < pos.irreversiblePly) break;
        if (s.key === key) seen++;
      }
      if (seen >= 2) result = { winner: null, reason: 'repetition' };
    }
  }
  return { pos, prev: state, move, notation, events, ply: state.ply + 1, legal, result, key };
}

/** Plays a legal move (given as a move object or as notation). Throws for anything else. */
export function playMove(state: GameState, move: Move | string): GameState {
  if (state.result !== null) throw new Error('The game is over.');
  const found =
    typeof move === 'string'
      ? state.legal.find((m) => moveToNotation(state.pos, m) === move)
      : state.legal.find((m) => sameMove(m, move));
  if (!found) {
    throw new Error(`Illegal move: ${typeof move === 'string' ? move : describeMove(move)}`);
  }
  return step(state, found);
}

/** From the first position to `state`, inclusive. */
export function history(state: GameState): GameState[] {
  const out: GameState[] = [];
  for (let s: GameState | null = state; s; s = s.prev) out.push(s);
  return out.reverse();
}

export function undo(state: GameState): GameState | null {
  return state.prev;
}

function isDefaultStart(pos: Position): boolean {
  const d = createPosition(pos.v);
  return (
    pos.sideToMove === d.sideToMove &&
    pos.movesLeft === d.movesLeft &&
    pos.ep === null &&
    pos.cells.every((piece, i) => {
      const ref = d.cells[i];
      return piece?.type === ref?.type && piece?.side === ref?.side && piece?.hasMoved === ref?.hasMoved;
    })
  );
}

export interface SavedGame {
  variant: string;
  version: string;
  fen?: string;
  moves: string[];
}

export function saveGame(state: GameState): SavedGame {
  const start = history(state)[0]!;
  const v = state.pos.v;
  const fen = start.ply === 0 && !isDefaultStart(start.pos) ? toFen(start.pos) : undefined;
  return {
    variant: v.id,
    version: v.version,
    ...(fen ? { fen } : {}),
    moves: history(state)
      .slice(1)
      .map((s) => s.notation!),
  };
}

export function loadGame(v: CompiledVariant, saved: SavedGame): GameState {
  let state = createGame(v, saved.fen ? { fen: saved.fen } : {});
  for (const notation of saved.moves) state = playMove(state, notation);
  return state;
}
