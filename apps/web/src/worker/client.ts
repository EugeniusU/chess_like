/**
 * The one engine Worker, shared by the play page and the editor.
 */
import type { ClientMessage, Request, WorkerMessage } from '../protocol';

type Listener = (message: WorkerMessage) => void;

let worker: Worker | null = null;
const listeners = new Set<Listener>();
const pending = new Map<number, { resolve: (message: WorkerMessage) => void; reject: (error: Error) => void }>();
let nextId = 1;

function fail(message: string): void {
  for (const waiter of pending.values()) waiter.reject(new Error(message));
  pending.clear();
  for (const listener of listeners) listener({ type: 'error', message });
}

function getWorker(): Worker {
  if (worker === null) {
    worker = new Worker(new URL('./engineWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.id !== undefined) {
        const waiter = pending.get(message.id);
        if (waiter) {
          pending.delete(message.id);
          if (message.type === 'error') waiter.reject(new Error(message.message));
          else waiter.resolve(message);
        }
        return;
      }
      for (const listener of listeners) listener(message);
    };
    worker.onerror = (event) => fail(event.message || 'The engine worker failed.');
    worker.onmessageerror = () => fail('The engine worker sent a message that could not be read.');
  }
  return worker;
}

/** Receives every message the Worker broadcasts. Returns the function that unsubscribes. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sends a message whose answers (if any) are broadcasts. */
export function send(message: ClientMessage): void {
  getWorker().postMessage(message);
}

/** Sends a message and resolves with the answer that carries the same id; an error answer rejects. */
export function request(message: ClientMessage): Promise<WorkerMessage> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...message, id } satisfies Request<ClientMessage['type']>);
  });
}
