/**
 * Messages between the UI thread and the engine Worker. For the play UI this is the whole
 * contract with the engine (the editor also imports the engine's pure authoring helpers, see
 * editor/model.ts). A message that carries an `id` is the answer to a request and goes only to
 * the requester; views, hints and errors without an `id` go to every listener.
 */
import type { Move, Validation, VariantDef, VariantInfo, View } from '@chesslike/engine';

export type SeatSpec =
  | { kind: 'human' }
  | { kind: 'random' }
  | { kind: 'greedy' }
  | { kind: 'search'; depth?: number; timeMs?: number };

export type ClientMessage =
  | { type: 'list' }
  /** Posts the current view again (for a page that was just opened). */
  | { type: 'refresh' }
  /** Starts a game from a shipped variant (`variantId`) or from variant data (`draft`). */
  | { type: 'new'; variantId?: string; draft?: unknown; seats: Record<string, SeatSpec>; seed?: number }
  | { type: 'move'; move: Move }
  | { type: 'undo' }
  | { type: 'hint' }
  /** The variant data the game in progress was started from; null for a shipped variant or when there is no game. */
  | { type: 'game-source' }
  /** Editor: compile variant data and describe it. With `flatten`, the answer carries a standalone copy (no `extends`). */
  | { type: 'validate'; draft: unknown; flatten?: boolean };

export type WorkerMessage = { id?: number } & (
  | {
      type: 'variants';
      variants: VariantInfo[];
      /** The resolved definitions of the shipped variants: what an editor may extend. */
      bases: Record<string, VariantDef>;
    }
  | { type: 'view'; view: View; thinking: string[] }
  | { type: 'hint'; move: Move | null }
  | { type: 'error'; message: string }
  | { type: 'game-source'; draft: unknown | null }
  | { type: 'validation'; draft: unknown; result: Validation }
);

export type Request<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }> & { id?: number };
