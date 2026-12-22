/**
 * Plain texts derived from a view: the result banner, the move list's rows and the status line.
 */
import type { GameEvent, HistoryEntry, Result, ResultReason, View } from '@chesslike/engine';
import { sideName, type VariantIndex } from './variantInfo';

const REASONS: Record<ResultReason, string> = {
  checkmate: 'checkmate',
  'royal-captured': 'royal-captured',
  checks: 'checks',
  zone: 'king of the hill',
  stalemate: 'stalemate',
  'fifty-move': 'the fifty-move rule',
  repetition: 'repetition',
};

/** "White wins by checkmate", "Draw by repetition". */
export function resultText(index: VariantIndex, result: Result): string {
  const reason = REASONS[result.reason];
  if (result.winner === null) return `Draw by ${reason}`;
  const winners = result.winner.map((side) => sideName(index, side)).join(' and ');
  return `${winners} wins by ${reason}`;
}

/** "White to move", "Black is thinking…", "Game over". */
export function statusText(view: View, index: VariantIndex, thinking: readonly string[]): string {
  if (view.result !== null) return 'Game over';
  const side = view.position.sideToMove;
  return thinking.includes(side) ? `${sideName(index, side)} is thinking…` : `${sideName(index, side)} to move`;
}

/** One side's moves in a row of the move list. */
export interface MoveListTurn {
  side: string;
  entries: HistoryEntry[];
}

export interface MoveListRow {
  number: number;
  turns: MoveListTurn[];
}

/**
 * Groups the history into numbered rows. A row starts with a turn of `firstSide` and holds the
 * other sides' turns up to the next one: "1. e2-e4 e7-e5" with one move per turn, or
 * "1. e2-e4 d2-d4 e7-e5 d7-d5" with two, where each turn's moves stay together.
 */
export function groupHistory(
  history: readonly HistoryEntry[],
  firstSide: string | undefined,
  movesPerTurn: number,
): MoveListRow[] {
  const rows: MoveListRow[] = [];
  history.forEach((entry, i) => {
    const row = rows[rows.length - 1];
    const last = row?.turns[row.turns.length - 1];
    // A turn ends after all its moves; the next move, by whoever, starts the next turn.
    const startsTurn = last === undefined || last.side !== entry.side || last.entries.length >= movesPerTurn;
    if (!startsTurn) {
      last.entries.push(entry);
      return;
    }
    // The first side's turn that follows another side's turn opens a row. The second move of a
    // turn never gets here, so it stays in its row; the very first move opens a row as well.
    const opensRow = row === undefined || (entry.side === firstSide && history[i - 1]?.side !== firstSide);
    if (opensRow) rows.push({ number: rows.length + 1, turns: [{ side: entry.side, entries: [entry] }] });
    else row.turns.push({ side: entry.side, entries: [entry] });
  });
  return rows;
}

/** Pieces a move took off the board: who captured what, for the "captured" trays. */
export interface CapturedPiece {
  /** The ply of the capturing move. */
  ply: number;
  /** The side that captured. */
  by: string;
  /** What was taken, as the type that would return to a hand. */
  type: string;
  /** The side the captured piece belonged to. */
  side: string;
}

/** The captures in the events of the move at `ply`, which the side `by` played. */
export function capturesIn(events: readonly GameEvent[], ply: number, by: string | undefined): CapturedPiece[] {
  if (by === undefined) return [];
  const out: CapturedPiece[] = [];
  for (const event of events) {
    if (event.type !== 'capture') continue;
    out.push({ ply, by, type: event.piece.baseType ?? event.piece.type, side: event.piece.side });
  }
  return out;
}

/** What one side captured, grouped by piece type. */
export interface CapturedGroup {
  type: string;
  side: string;
  count: number;
}

export function groupCaptured(captured: readonly CapturedPiece[]): Map<string, CapturedGroup[]> {
  const out = new Map<string, CapturedGroup[]>();
  for (const entry of captured) {
    const tray = out.get(entry.by) ?? [];
    const known = tray.find((group) => group.type === entry.type);
    if (known === undefined) tray.push({ type: entry.type, side: entry.side, count: 1 });
    else known.count += 1;
    out.set(entry.by, tray);
  }
  return out;
}
