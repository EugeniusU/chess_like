/**
 * @chesslike/ai — controllers that pick a move for the side to move.
 *
 * A controller reads the game state it is given and nothing else (later, with hidden
 * information, it will be given a censored state). Three kinds share one small alpha-beta
 * search and differ in how far they look and how much randomness they allow:
 *
 * - `random`: uniform choice.
 * - `greedy`: one move ahead, so it takes the best capture and avoids obvious blunders, but
 *   varies a lot.
 * - `search`: iterative-deepening alpha-beta with capture-only quiescence. A fun opponent.
 */
import { applyMove, legalMoves, resolve } from '@chesslike/engine';
import type { GameState, Move, Position } from '@chesslike/engine';

export type AiKind = 'random' | 'greedy' | 'search';

export interface AiContext {
  /** The state to move in. */
  state: GameState;
  /** Seeded random source, so that games are reproducible. */
  random: () => number;
}

export interface AiController {
  readonly kind: AiKind;
  readonly label: string;
  choose(ctx: AiContext): Move;
  /** Every legal move with its score from the mover's perspective, best first. */
  rank(state: GameState): Ranked[];
}

export interface AiOptions {
  kind?: AiKind;
  /** Search depth for `search`; default 3, or 2 when the position has more than 50 moves. */
  depth?: number;
  /** Time budget for `search`; default 1200 ms. */
  timeMs?: number;
  /** Moves within this margin (in piece values) of the best are chosen at random. */
  margin?: number;
}

/** mulberry32. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MATE = 1_000_000;

interface SearchConfig {
  depth: number;
  timeMs: number;
  margin: number;
  quiescence: number;
}

export interface Ranked {
  move: Move;
  score: number;
}

function describe(move: Move): string {
  if (move.kind === 'move') return `${move.from}-${move.to}`;
  if (move.kind === 'ability') return `ability ${move.ability}`;
  return move.kind;
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))]!;
}

class SearchController implements AiController {
  /** Receives every root score per depth when set (debugging aid). */
  static debug: ((message: string) => void) | null = null;

  constructor(
    readonly kind: AiKind,
    readonly label: string,
    private readonly config: SearchConfig,
  ) {}

  choose(ctx: AiContext): Move {
    const { state } = ctx;
    const moves = state.legal;
    if (moves.length === 0) throw new Error(`${this.kind} was asked to move in a finished game.`);
    if (moves.length === 1 || this.kind === 'random') return pick(moves, ctx.random);
    const ranked = this.rank(state);
    const best = ranked[0]!.score;
    const candidates = ranked.filter((r) => r.score >= best - this.config.margin).map((r) => r.move);
    return pick(candidates, ctx.random);
  }

  /** Every legal move with its score from the mover's perspective, best first. */
  rank(state: GameState): Ranked[] {
    const moves = state.legal;
    if (moves.length === 0) return [];

    const v = state.pos.v;
    const rootTeam = v.teamOf[state.pos.sideToMove]!;
    const values = new Map<string, number>(v.pieceOrder.map((id) => [id, v.pieces.get(id)!.value]));
    const isMine = (side: string) => v.teamOf[side] === rootTeam;
    let nodes = 0;
    const deadline = Date.now() + this.config.timeMs;
    let aborted = false;

    /** Material balance from the root team's perspective. */
    const evaluate = (p: Position): number => {
      let score = 0;
      for (const piece of p.cells) {
        if (piece === null) continue;
        const value = values.get(piece.type) ?? 100;
        score += isMine(piece.side) ? value : -value;
      }
      if (p.hands) {
        for (const side of v.sides) {
          const sign = isMine(side.id) ? 1 : -1;
          for (const [type, count] of Object.entries(p.hands[side.id] ?? {})) {
            score += sign * (values.get(type) ?? 100) * count * 0.9;
          }
        }
      }
      return score;
    };

    /** Winning and losing scores, so the search prefers fast wins and slow losses. */
    const terminalScore = (p: Position, moves: Move[], ply: number): number | null => {
      const result = resolve(p, moves);
      if (result === null) return null;
      if (result.winner === null) return 0;
      const won = result.winner.some((side) => isMine(side));
      return (won ? 1 : -1) * (MATE - ply);
    };

    /** Ordering key: captures and promotions first. */
    const orderKey = (p: Position, move: Move): number => {
      if (move.kind !== 'move') return move.kind === 'ability' ? 1 : 0;
      const victim = move.ep ? 'pawn' : (p.cells[move.to]?.type ?? null);
      const captured = victim === null ? 0 : (values.get(victim) ?? 100);
      const promotion = move.promotion ? (values.get(move.promotion) ?? 0) - 100 : 0;
      return captured * 10 + promotion;
    };

    /** Capture-only search at the horizon, so pieces are not left hanging unseen. */
    const quiescence = (p: Position, alpha: number, beta: number, ply: number, left: number): number => {
      if (left === 0) return evaluate(p);
      const moves = legalMoves(p);
      const end = terminalScore(p, moves, ply);
      if (end !== null) return end;
      const stand = evaluate(p);
      const maximizing = isMine(p.sideToMove);
      if (maximizing) {
        if (stand >= beta) return stand;
        alpha = Math.max(alpha, stand);
      } else {
        if (stand <= alpha) return stand;
        beta = Math.min(beta, stand);
      }
      const captures = moves.filter((m) => orderKey(p, m) > 0);
      captures.sort((a, b) => orderKey(p, b) - orderKey(p, a));
      let best = stand;
      for (const move of captures) {
        const score = quiescence(applyMove(p, move).pos, alpha, beta, ply + 1, left - 1);
        if (maximizing) {
          if (score > best) best = score;
          if (best > alpha) alpha = best;
        } else {
          if (score < best) best = score;
          if (best < beta) beta = best;
        }
        if (beta <= alpha) break;
      }
      return best;
    };

    const search = (p: Position, depth: number, alpha: number, beta: number, ply: number): number => {
      if ((++nodes & 127) === 0 && Date.now() > deadline) aborted = true;
      if (aborted) return 0;
      const moves = legalMoves(p);
      const end = terminalScore(p, moves, ply);
      if (end !== null) return end;
      if (depth === 0) return quiescence(p, alpha, beta, ply, this.config.quiescence);
      moves.sort((a, b) => orderKey(p, b) - orderKey(p, a));
      const maximizing = isMine(p.sideToMove);
      let best = maximizing ? -Infinity : Infinity;
      for (const move of moves) {
        const score = search(applyMove(p, move).pos, depth - 1, alpha, beta, ply + 1);
        if (aborted) return 0;
        if (maximizing) {
          if (score > best) best = score;
          if (best > alpha) alpha = best;
        } else {
          if (score < best) best = score;
          if (best < beta) beta = best;
        }
        if (beta <= alpha) break;
      }
      return best;
    };

    // Iterative deepening; a depth that runs out of time is discarded as a whole.
    const maxDepth = this.config.depth > 0 ? this.config.depth : moves.length > 50 ? 2 : 3;
    let ranked: Ranked[] = [...moves]
      .sort((a, b) => orderKey(state.pos, b) - orderKey(state.pos, a))
      .map((move) => ({ move, score: 0 }));
    let completed = 0;
    for (let depth = 1; depth <= maxDepth && !aborted; depth++) {
      const attempt: Ranked[] = [];
      let alpha = -Infinity;
      for (const { move } of ranked) {
        // Widen the window by the margin: moves that could become candidates get an exact
        // score, the rest return a bound below the margin and can never be picked.
        const floor = alpha === -Infinity ? -Infinity : alpha - this.config.margin - 1;
        const score = search(applyMove(state.pos, move).pos, depth - 1, floor, Infinity, 1);
        if (aborted) break;
        attempt.push({ move, score });
        if (score > alpha) alpha = score;
      }
      if (aborted || attempt.length === 0) break;
      attempt.sort((a, b) => b.score - a.score);
      if (SearchController.debug) {
        SearchController.debug(`depth ${depth}: ${attempt.map((r) => `${describe(r.move)}=${r.score}`).join(' ')}`);
      }
      ranked = attempt;
      completed = depth;
    }
    return completed === 0 ? moves.map((move) => ({ move, score: 0 })) : ranked;
  }
}

/** Creates a controller. Controllers are stateless; randomness comes from the context. */
export function createAi(options: AiOptions = {}): AiController {
  const kind = options.kind ?? 'search';
  const margin = options.margin;
  switch (kind) {
    case 'random':
      return new SearchController('random', 'Random', { depth: 0, timeMs: 0, margin: 0, quiescence: 0 });
    case 'greedy':
      return new SearchController('greedy', 'Greedy', {
        depth: 1,
        timeMs: 300,
        margin: margin ?? 80,
        quiescence: 2,
      });
    default:
      return new SearchController('search', 'Search', {
        depth: options.depth ?? 0,
        timeMs: options.timeMs ?? 1200,
        margin: margin ?? 15,
        quiescence: 6,
      });
  }
}
