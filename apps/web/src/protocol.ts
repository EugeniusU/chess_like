/**
 * Messages between the UI thread and the engine Worker. The UI never imports the engine;
 * this is the whole contract.
 */
import type { Move, VariantInfo, View } from '@chesslike/engine';

export type SeatSpec =
  | { kind: 'human' }
  | { kind: 'random' }
  | { kind: 'greedy' }
  | { kind: 'search'; depth?: number; timeMs?: number };

export type ClientMessage =
  | { type: 'list' }
  | { type: 'new'; variantId: string; seats: Record<string, SeatSpec>; seed?: number }
  | { type: 'move'; move: Move }
  | { type: 'undo' }
  | { type: 'hint' };

export type WorkerMessage =
  | { type: 'variants'; variants: VariantInfo[] }
  | { type: 'view'; view: View; thinking: string[] }
  | { type: 'hint'; move: Move | null }
  | { type: 'error'; message: string };
