/**
 * The UI's only connection to the game: a hook that talks to the engine Worker.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Move, VariantInfo, View } from '@chesslike/engine';
import type { ClientMessage, SeatSpec, WorkerMessage } from './protocol';

export interface EngineApi {
  variants: VariantInfo[];
  view: View | null;
  /** Sides whose AI is thinking right now. */
  thinking: string[];
  hint: Move | null;
  error: string | null;
  newGame(variantId: string, seats: Record<string, SeatSpec>, seed?: number): void;
  move(move: Move): void;
  undo(): void;
  requestHint(): void;
  clearHint(): void;
  dismissError(): void;
}

export function useEngine(): EngineApi {
  const worker = useRef<Worker | null>(null);
  if (worker.current === null) {
    worker.current = new Worker(new URL('./worker/engineWorker.ts', import.meta.url), { type: 'module' });
  }
  const [variants, setVariants] = useState<VariantInfo[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [thinking, setThinking] = useState<string[]>([]);
  const [hint, setHint] = useState<Move | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const w = worker.current!;
    const onMessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      switch (message.type) {
        case 'variants':
          setVariants(message.variants);
          break;
        case 'view':
          setView(message.view);
          setThinking(message.thinking);
          setHint(null);
          break;
        case 'hint':
          setHint(message.move);
          break;
        case 'error':
          setError(message.message);
          break;
      }
    };
    const onError = (event: ErrorEvent) => setError(event.message || 'The engine worker failed.');
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    w.postMessage({ type: 'list' } satisfies ClientMessage);
    return () => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
    };
  }, []);

  const send = useCallback((message: ClientMessage) => {
    worker.current!.postMessage(message);
  }, []);

  const newGame = useCallback(
    (variantId: string, seats: Record<string, SeatSpec>, seed?: number) => send({ type: 'new', variantId, seats, seed }),
    [send],
  );
  const move = useCallback((m: Move) => send({ type: 'move', move: m }), [send]);
  const undo = useCallback(() => send({ type: 'undo' }), [send]);
  const requestHint = useCallback(() => send({ type: 'hint' }), [send]);
  const clearHint = useCallback(() => setHint(null), []);
  const dismissError = useCallback(() => setError(null), []);

  return { variants, view, thinking, hint, error, newGame, move, undo, requestHint, clearHint, dismissError };
}
