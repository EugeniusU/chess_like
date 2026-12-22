/**
 * Seats: who controls a side. The UI keeps the seats it started the game with (the Worker has
 * its own copy) to label sides and to know when the human may move.
 */
import type { SeatSpec } from './protocol';

export const SEAT_KINDS = ['human', 'random', 'greedy', 'search'] as const;
export type SeatKind = (typeof SEAT_KINDS)[number];

const LABELS: Record<SeatKind, string> = { human: 'Human', random: 'Random', greedy: 'Greedy', search: 'Search' };

export function seatLabel(seat: SeatSpec | undefined): string {
  return seat === undefined ? 'Unassigned' : LABELS[seat.kind];
}

/** Search depth choices; 0 lets the AI pick a depth itself. */
export const DEPTH_OPTIONS = [0, 2, 3, 4] as const;
export const DEFAULT_DEPTH = 0;
/** Time per move choices, in milliseconds. */
export const TIME_OPTIONS = [300, 900, 2000] as const;
export const DEFAULT_TIME_MS = 900;

/** A seat as the New game dialog edits it: select values are strings. */
export interface SeatDraft {
  kind: SeatKind;
  depth: string;
  timeMs: string;
}

export function seatDraft(seat: SeatSpec | undefined): SeatDraft {
  return {
    kind: seat?.kind ?? 'human',
    depth: String(seat?.kind === 'search' ? seat.depth ?? DEFAULT_DEPTH : DEFAULT_DEPTH),
    timeMs: String(seat?.kind === 'search' ? seat.timeMs ?? DEFAULT_TIME_MS : DEFAULT_TIME_MS),
  };
}

/** Back to a `SeatSpec`, with only the offered values (a value that is not one of them falls back). */
export function seatSpec(draft: SeatDraft): SeatSpec {
  if (draft.kind !== 'search') return { kind: draft.kind };
  const depth = DEPTH_OPTIONS.find((option) => String(option) === draft.depth) ?? DEFAULT_DEPTH;
  const timeMs = TIME_OPTIONS.find((option) => String(option) === draft.timeMs) ?? DEFAULT_TIME_MS;
  return { kind: 'search', depth, timeMs };
}

/** The default for a side by its place in the variant: Human, Search, then Random. */
export function defaultDraft(position: number): SeatDraft {
  const kind: SeatKind = position === 0 ? 'human' : position === 1 ? 'search' : 'random';
  return { kind, depth: String(DEFAULT_DEPTH), timeMs: String(DEFAULT_TIME_MS) };
}
