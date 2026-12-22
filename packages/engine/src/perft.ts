/** Perft: count leaf nodes of the legal-move tree. The standard correctness test for move generation. */
import { applyMove } from './apply';
import { legalMoves } from './moves';
import { moveToNotation } from './notation';
import type { Position } from './state';

export function perft(pos: Position, depth: number): number {
  const moves = legalMoves(pos);
  if (depth <= 1) return moves.length;
  let nodes = 0;
  for (const move of moves) nodes += perft(applyMove(pos, move).pos, depth - 1);
  return nodes;
}

/** Per root move, for comparing with reference engines when a count differs. */
export function divide(pos: Position, depth: number): { notation: string; nodes: number }[] {
  return legalMoves(pos)
    .map((move) => ({ notation: moveToNotation(pos, move), nodes: perft(applyMove(pos, move).pos, depth - 1) }))
    .sort((a, b) => a.notation.localeCompare(b.notation));
}
