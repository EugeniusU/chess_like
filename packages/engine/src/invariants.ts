/**
 * Invariants that must hold in every position a game can reach. Used by the property-based
 * tests and optionally by the self-play runner to catch engine bugs on random games.
 */
import { isInCheck } from './moves';
import type { Position } from './state';
import { isAttacked } from './attack';
import type { GameEvent } from './types';

/** Returns a description of every violated invariant; empty means the position is consistent. */
export function invariantViolations(pos: Position, prev?: Position, events?: GameEvent[]): string[] {
  const v = pos.v;
  const out: string[] = [];
  const fail = (message: string) => out.push(message);
  const ids = new Set<number>();
  let onBoard = 0;

  pos.cells.forEach((piece, cell) => {
    if (piece === null) return;
    onBoard++;
    if (ids.has(piece.id)) fail(`piece id ${piece.id} appears more than once`);
    ids.add(piece.id);
    if (!v.side.has(piece.side)) fail(`piece ${piece.id} has unknown side "${piece.side}"`);
    if (!v.pieces.has(piece.type)) fail(`piece ${piece.id} has unknown type "${piece.type}"`);
    if (v.isWall[cell]) fail(`piece ${piece.id} stands on a wall at ${v.cellNames[cell]}`);
    if (piece.id >= pos.nextId) fail(`piece id ${piece.id} is not below nextId ${pos.nextId}`);
  });

  if (pos.hands) {
    for (const side of v.sides) {
      const hand = pos.hands[side.id] ?? {};
      for (const [type, count] of Object.entries(hand)) {
        if (!v.pieces.has(type)) fail(`hand of ${side.id} has unknown type "${type}"`);
        if (!(count > 0)) fail(`hand of ${side.id} has non-positive count ${count} of ${type}`);
      }
    }
  }

  if (!v.turnOrder.includes(pos.sideToMove)) fail(`side to move "${pos.sideToMove}" is not in the turn order`);
  if (v.turnOrder[pos.turnPos] !== pos.sideToMove) fail('turnPos does not point at the side to move');
  if (pos.movesLeft < 1 || pos.movesLeft > v.turn.movesPerTurn) fail(`movesLeft ${pos.movesLeft} is out of range`);
  if (pos.ep !== null && pos.cells[pos.ep] !== null) fail('en-passant target cell is occupied');

  // The legal-move oracle: after a move, the mover's royals are safe whenever royal safety is on.
  if (pos.lastMoveSide !== null && v.rule.royalSafety && v.initialRoyals[pos.lastMoveSide] !== 0) {
    if (isInCheck(pos, pos.lastMoveSide)) fail(`${pos.lastMoveSide} ended a move with its royal attacked`);
  }

  // Piece conservation: pieces leave only through captures without a hand, or through triggers.
  if (prev !== undefined && events !== undefined) {
    const total = (p: Position) =>
      p.cells.reduce((n, piece) => n + (piece === null ? 0 : 1), 0) +
      (p.hands ? Object.values(p.hands).reduce((n, hand) => n + Object.values(hand).reduce((a, b) => a + b, 0), 0) : 0);
    const captured = events.filter((e) => e.type === 'capture').length;
    const removed = events.filter((e) => e.type === 'removed').length;
    const expected = total(prev) - removed - (pos.hands ? 0 : captured);
    if (total(pos) !== expected) {
      fail(`piece total changed from ${total(prev)} to ${total(pos)}; expected ${expected}`);
    }
    if (pos.ply !== prev.ply + 1) fail('ply did not advance by one');
  }

  return out;
}

/** Is any royal of `side` attacked? Independent of isInCheck's helper structure for cross-checking. */
export function royalAttacked(pos: Position, side: string): boolean {
  const v = pos.v;
  const enemies = v.enemiesOf[side] ?? [];
  return pos.cells.some(
    (piece, cell) => piece !== null && piece.side === side && v.royalTypes.has(piece.type) && isAttacked(pos, cell, enemies),
  );
}
