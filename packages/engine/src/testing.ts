/** Helpers for engine tests: the shipped classic variant, and variants derived from it. */
import classic from '../../variants/variants/classic.json';
import type { CompiledVariant } from './compile';
import { compileVariant } from './compile';
import { parseFen } from './fen';
import type { GameState } from './game';
import { legalMoves } from './moves';
import { moveToNotation } from './notation';
import { playMove } from './game';
import type { Position } from './state';

export const CLASSIC = classic;

export function chess(): CompiledVariant {
  return compileVariant(classic);
}

/** A variant derived from classic chess that states only its differences (exercises `extends`). */
export function derive(over: Record<string, unknown>, id = 'test'): CompiledVariant {
  return compileVariant(
    { id, name: 'Test variant', extends: 'classic', ...over },
    { resolve: () => classic },
  );
}

export function idx(v: CompiledVariant, cell: string): number {
  const index = v.cellNames.indexOf(cell);
  if (index < 0) throw new Error(`No cell "${cell}" on this board.`);
  return index;
}

export function fen(v: CompiledVariant, f: string): Position {
  return parseFen(v, f);
}

/** Sorted notation of every legal move in a FEN position. */
export function legal(v: CompiledVariant, f: string): string[] {
  const pos = parseFen(v, f);
  return legalMoves(pos)
    .map((m) => moveToNotation(pos, m))
    .sort();
}

/** Notation of the legal moves of a game state, sorted. */
export function notations(state: GameState): string[] {
  return state.legal.map((m) => moveToNotation(state.pos, m)).sort();
}

export function play(state: GameState, ...moves: string[]): GameState {
  let current = state;
  for (const notation of moves) current = playMove(current, notation);
  return current;
}
