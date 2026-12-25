/**
 * The editor pages' errands to the engine Worker: compile variant data, make a standalone
 * copy, and start games from variant data.
 */
import type { Validation } from '@chesslike/engine';
import { setGameSeats } from '../gameSeats';
import type { SeatSpec } from '../protocol';
import { request, send } from '../worker/client';

/** What a game starts from: a shipped variant, or variant data (from the editor, the library or a share link). */
export type GameSource = { variantId?: string; draft?: unknown };

function unexpected(type: string): never {
  throw new Error(`Unexpected answer from the engine: "${type}".`);
}

/** Compiles variant data: errors with suggestions, notices, rule cards and facts. Never throws for bad data. */
export async function validateDraft(draft: unknown): Promise<Validation> {
  const answer = await request({ type: 'validate', draft });
  return answer.type === 'validation' ? answer.result : unexpected(answer.type);
}

/** A standalone copy of valid variant data (no `extends`), as share links carry. */
export async function flattenDraft(draft: unknown): Promise<unknown> {
  const answer = await request({ type: 'validate', draft, flatten: true });
  if (answer.type !== 'validation') return unexpected(answer.type);
  if (!answer.result.ok) throw new Error('The variant is not valid, so it cannot be shared.');
  return answer.draft;
}

/** The variant data the game in progress was started from; null for a shipped variant or when there is no game. */
export async function gameSource(): Promise<unknown | null> {
  const answer = await request({ type: 'game-source' });
  return answer.type === 'game-source' ? answer.draft : unexpected(answer.type);
}

/** Starts a game and records who plays, so the play page knows when the human may move. */
export function startGame(source: GameSource, seats: Record<string, SeatSpec>, seed?: number): void {
  setGameSeats(seats);
  send({ type: 'new', ...source, seats, ...(seed !== undefined ? { seed } : {}) });
}
