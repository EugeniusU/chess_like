/**
 * The engine Worker: owns the game state, runs the AI, answers with views, and compiles
 * variant data for the editor.
 */
import { createAi, seededRandom } from '@chesslike/ai';
import {
  compileVariant,
  createGame,
  createView,
  describeVariant,
  flattenVariant,
  playMove,
  validateVariant,
} from '@chesslike/engine';
import type { CompiledVariant, GameState } from '@chesslike/engine';
import { RAW, listVariants, registry } from '@chesslike/variants';
import type { ClientMessage, Request, SeatSpec, WorkerMessage } from '../protocol';

const scope = self as unknown as {
  postMessage(message: WorkerMessage): void;
  onmessage: ((event: MessageEvent<Request<ClientMessage['type']>>) => void) | null;
};

let variant: CompiledVariant | null = null;
let state: GameState | null = null;
let seats: Record<string, SeatSpec> = {};
let random = seededRandom(1);
/** Bumped on every new game and undo; pending AI work from an older generation is dropped. */
let generation = 0;
let pending: ReturnType<typeof setTimeout> | null = null;
/** The side whose AI is thinking, or null. */
let thinkingSide: string | null = null;
/** The variant data the game was started from, when it is not a shipped variant. */
let sourceDraft: unknown = null;

/** Bases a draft may extend: the shipped variants. */
const resolveBase = (id: string): unknown => RAW[id];

function post(message: WorkerMessage): void {
  scope.postMessage(message);
}

function isHuman(side: string): boolean {
  return seats[side]?.kind === 'human';
}

function allHuman(): boolean {
  return variant !== null && variant.sides.every((side) => isHuman(side.id));
}

function thinking(): string[] {
  return thinkingSide === null ? [] : [thinkingSide];
}

function cancelAi(): void {
  generation += 1;
  if (pending !== null) {
    clearTimeout(pending);
    pending = null;
  }
  thinkingSide = null;
}

function accept(next: GameState): void {
  state = next;
  thinkingSide = null;
  post({ type: 'view', view: createView(next), thinking: [] });
}

/** Starts the AI for the side to move if an AI sits there; repeats until a human turn or the end. */
function scheduleAi(): void {
  if (!state || state.result !== null) return;
  const side = state.pos.sideToMove;
  const seat = seats[side];
  if (!seat || seat.kind === 'human') return;
  const current = state;
  const gen = generation;
  thinkingSide = side;
  post({ type: 'view', view: createView(current), thinking: thinking() });
  pending = setTimeout(
    () => {
      pending = null;
      if (gen !== generation || state !== current) return;
      try {
        const ai = createAi({
          kind: seat.kind,
          depth: seat.kind === 'search' ? (seat.depth ?? 0) : 0,
          timeMs: seat.kind === 'search' ? (seat.timeMs ?? 900) : 300,
        });
        const move = ai.choose({ state: current, random });
        accept(playMove(current, move));
        scheduleAi();
      } catch (error) {
        thinkingSide = null;
        post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
      }
    },
    350,
  );
}

function compileDraft(draft: unknown): CompiledVariant {
  const result = validateVariant(draft, { resolve: resolveBase });
  if (!result.ok) {
    const first = result.issues.find((issue) => issue.level === 'error');
    throw new Error(`The variant is not valid: ${first ? `${first.path ? `${first.path}: ` : ''}${first.message}` : 'unknown error'}`);
  }
  return compileVariant(draft, { resolve: resolveBase });
}

function startGame(source: { variantId?: string; draft?: unknown }, nextSeats: Record<string, SeatSpec>, seed?: number): void {
  const next = source.draft !== undefined ? compileDraft(source.draft) : registry.get(source.variantId ?? '')?.variant;
  if (!next) throw new Error('Unknown variant.');
  cancelAi();
  variant = next;
  sourceDraft = source.draft ?? null;
  seats = nextSeats;
  random = seededRandom((seed ?? Date.now()) >>> 0);
  for (const side of next.sides) {
    if (!seats[side.id]) throw new Error(`Choose who plays ${side.name}.`);
  }
  accept(createGame(next));
  scheduleAi();
}

/**
 * Where the human last had a decision: the start of their previous turn when AIs play, or
 * simply the previous move in hotseat. Null when there is nothing to undo.
 */
function humanDecisionPoint(from: GameState): GameState | null {
  if (allHuman()) return from.prev;
  const fullTurn = variant?.turn.movesPerTurn ?? 1;
  const humanTurnStart = (s: GameState) => isHuman(s.pos.sideToMove) && s.pos.movesLeft === fullTurn;
  let s: GameState | null = from.result === null && humanTurnStart(from) ? from.prev : from;
  while (s && s.prev && !humanTurnStart(s)) s = s.prev;
  return s;
}

scope.onmessage = (event) => {
  const { id } = event.data;
  const message: ClientMessage = event.data;
  try {
    switch (message.type) {
      case 'list':
        post({
          id,
          type: 'variants',
          variants: listVariants().map(describeVariant),
          bases: Object.fromEntries([...registry].map(([id, entry]) => [id, entry.variant.def])),
        });
        break;
      case 'refresh':
        if (state) post({ type: 'view', view: createView(state), thinking: thinking() });
        break;
      case 'new':
        startGame(message, message.seats, message.seed);
        break;
      case 'move':
        if (!state) throw new Error('No game in progress.');
        if (!isHuman(state.pos.sideToMove)) throw new Error('It is not a human turn.');
        cancelAi();
        let next: GameState;
        try {
          next = playMove(state, message.move);
        } catch {
          throw new Error('That move is not allowed in this position.');
        }
        accept(next);
        scheduleAi();
        break;
      case 'undo': {
        if (!state) break;
        cancelAi();
        const target = humanDecisionPoint(state);
        if (target) {
          accept(target);
          // Undo can land on a position where an AI is to move (the human plays a later side,
          // or every seat is an AI); the AI must then play on.
          scheduleAi();
        }
        break;
      }
      case 'hint': {
        if (!state || state.result !== null) {
          post({ type: 'hint', move: null });
          break;
        }
        const current = state;
        const ai = createAi({ kind: 'search', depth: 0, timeMs: 1500, margin: 0 });
        const move = ai.choose({ state: current, random });
        post({ type: 'hint', move: state === current ? move : null });
        break;
      }
      case 'game-source':
        post({ id, type: 'game-source', draft: sourceDraft });
        break;
      case 'validate': {
        const result = validateVariant(message.draft, { resolve: resolveBase });
        const draft = message.flatten && result.ok ? flattenVariant(message.draft, { resolve: resolveBase }) : message.draft;
        post({ id, type: 'validation', draft, result });
        break;
      }
    }
  } catch (error) {
    post({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
