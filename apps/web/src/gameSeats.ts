/**
 * Who plays which side in the game in progress. The Worker keeps its own copy; the UI keeps
 * this one to label sides and to know when the human may move. Any page can start a game,
 * so the seats live outside the play page's React state.
 */
import { useSyncExternalStore } from 'react';
import type { SeatSpec } from './protocol';

let current: Record<string, SeatSpec> = {};
const EMPTY: Record<string, SeatSpec> = {};
const listeners = new Set<() => void>();

export function gameSeats(): Record<string, SeatSpec> {
  return current;
}

export function setGameSeats(seats: Record<string, SeatSpec>): void {
  current = seats;
  for (const listener of listeners) listener();
}

export function useGameSeats(): Record<string, SeatSpec> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => current,
    () => EMPTY,
  );
}
