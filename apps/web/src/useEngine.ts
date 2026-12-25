/**
 * The play UI's connection to the engine: a hook that listens to the shared engine Worker.
 */
import { useCallback, useEffect, useState } from 'react';
import type { Move, VariantDef, VariantInfo, View } from '@chesslike/engine';
import type { WorkerMessage } from './protocol';
import { send, subscribe } from './worker/client';

export interface EngineApi {
  /** The shipped variants, as the New game dialog lists them. */
  variants: VariantInfo[];
  /** Their resolved definitions, for the editor. */
  bases: Record<string, VariantDef>;
  view: View | null;
  /** Sides whose AI is thinking right now. */
  thinking: string[];
  hint: Move | null;
  error: string | null;
  move(move: Move): void;
  undo(): void;
  requestHint(): void;
  clearHint(): void;
  dismissError(): void;
}

export function useEngine(): EngineApi {
  const [variants, setVariants] = useState<VariantInfo[]>([]);
  const [bases, setBases] = useState<Record<string, VariantDef>>({});
  const [view, setView] = useState<View | null>(null);
  const [thinking, setThinking] = useState<string[]>([]);
  const [hint, setHint] = useState<Move | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribe((message: WorkerMessage) => {
      switch (message.type) {
        case 'variants':
          setVariants(message.variants);
          setBases(message.bases);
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
        default:
          // Answers to requests go to their requester.
          break;
      }
    });
    send({ type: 'list' });
    send({ type: 'refresh' });
    return unsubscribe;
  }, []);

  const move = useCallback((m: Move) => send({ type: 'move', move: m }), []);
  const undo = useCallback(() => send({ type: 'undo' }), []);
  const requestHint = useCallback(() => send({ type: 'hint' }), []);
  const clearHint = useCallback(() => setHint(null), []);
  const dismissError = useCallback(() => setError(null), []);

  return { variants, bases, view, thinking, hint, error, move, undo, requestHint, clearHint, dismissError };
}
