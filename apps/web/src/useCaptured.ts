/**
 * Pieces taken off the board so far, per capturing side.
 *
 * A view only carries the events of its last move, so captures of earlier moves are remembered
 * by ply. Earlier plies cannot change without passing through a lower ply (undo), where the
 * log is rebuilt, so "everything before the current ply" is always current.
 */
import { useEffect, useState } from 'react';
import type { View } from '@chesslike/engine';
import { capturesIn, type CapturedPiece } from './gameText';

function sameEntries(a: readonly CapturedPiece[], b: readonly CapturedPiece[]): boolean {
  return a.length === b.length && a.every((entry, i) => entry === b[i]);
}

export function useCaptured(view: View | null): CapturedPiece[] {
  const [log, setLog] = useState<CapturedPiece[]>([]);

  useEffect(() => {
    setLog((previous) => {
      if (view === null) return previous.length === 0 ? previous : [];
      const ply = view.position.ply;
      const before = previous.filter((entry) => entry.ply < ply);
      const mover = view.history[view.history.length - 1]?.side;
      const next = [...before, ...capturesIn(view.events, ply, mover)];
      return sameEntries(previous, next) ? previous : next;
    });
  }, [view]);

  if (view === null) return [];
  // The current ply comes straight from the view, so nothing lags a render behind.
  const ply = view.position.ply;
  const mover = view.history[view.history.length - 1]?.side;
  return [...log.filter((entry) => entry.ply < ply), ...capturesIn(view.events, ply, mover)];
}
