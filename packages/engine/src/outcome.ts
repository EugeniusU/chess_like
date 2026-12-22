/** Results: every rule except repetition, which needs history (see game.ts). */
import { isInCheck, legalMoves } from './moves';
import { royalCells, type Position } from './state';
import type { Move, Result, ResultReason } from './types';

function win(winner: string[], reason: ResultReason): Result {
  return { winner, reason };
}

function loss(v: Position['v'], loser: string, reason: ResultReason): Result {
  const team = v.teamOf[loser] ?? -1;
  return { winner: v.sides.filter((s) => s.team !== team).map((s) => s.id), reason, loser };
}

/** The result of the game in this position, or null while it goes on. `moves` may be passed to avoid recomputing. */
export function resolve(pos: Position, moves?: Move[]): Result | null {
  const v = pos.v;

  for (const side of v.sides) {
    if ((v.initialRoyals[side.id] ?? 0) > 0 && royalCells(pos, side.id).length === 0) {
      return loss(v, side.id, 'royal-captured');
    }
  }

  if (v.rule.winOnChecks !== null) {
    for (const side of v.sides) {
      if ((pos.checks[side.id] ?? 0) >= v.rule.winOnChecks) return win([side.id], 'checks');
    }
  }

  if (v.rule.kingOfTheHill !== null) {
    for (const side of v.sides) {
      const info = v.side.get(side.id)!;
      for (const cell of royalCells(pos, side.id)) {
        if (v.rule.kingOfTheHill(cell, info)) return win([side.id], 'zone');
      }
    }
  }

  const legal = moves ?? legalMoves(pos);
  if (legal.length === 0) {
    const side = pos.sideToMove;
    if (isInCheck(pos, side)) return loss(v, side, 'checkmate');
    return v.rule.stalemate === 'loss'
      ? loss(v, side, 'stalemate')
      : { winner: null, reason: 'stalemate' };
  }

  if (v.rule.fiftyMove !== null && pos.halfmove >= v.rule.fiftyMove) {
    return { winner: null, reason: 'fifty-move' };
  }
  return null;
}
