/**
 * @chesslike/runner — the game loop, independent of any UI.
 *
 * The app plugs a human controller (resolved from clicks) and AI controllers in; tests and the
 * self-play CLI plug in two AIs. Every game is reproducible from its seed and move list.
 */
import { createGame, invariantViolations, isInCheck, playMove } from '@chesslike/engine';
import type { CompiledVariant, GameState, Move, Result } from '@chesslike/engine';

export interface Controller {
  readonly name: string;
  choose(ctx: { state: GameState }): Move | Promise<Move>;
}

export interface RunOptions {
  variant: CompiledVariant;
  /** One controller per side id. */
  controllers: Record<string, Controller>;
  fen?: string;
  /** Games longer than this are recorded as unfinished; default 600 plies. */
  maxPlies?: number;
  /** Check engine invariants after every move; default true. */
  checkInvariants?: boolean;
  onState?: (state: GameState) => void;
}

export interface GameRecord {
  variantId: string;
  result: Result | null;
  /** The result's reason, or `move-limit` when the game was cut off. */
  reason: string;
  plies: number;
  moves: string[];
  /** Number of captured pieces by victim type. */
  captures: Record<string, number>;
  /** Checks given, counted at the end of turns. */
  checks: number;
  finalState: GameState;
}

export async function runGame(options: RunOptions): Promise<GameRecord> {
  const { variant, controllers } = options;
  const maxPlies = options.maxPlies ?? 600;
  let state = createGame(variant, options.fen ? { fen: options.fen } : {});
  const moves: string[] = [];
  const captures: Record<string, number> = {};
  let checks = 0;

  while (state.result === null && state.ply < maxPlies) {
    const side = state.pos.sideToMove;
    const controller = controllers[side];
    if (!controller) throw new Error(`No controller for side "${side}".`);
    const previous = state;
    const move = await controller.choose({ state });
    state = playMove(state, move);
    moves.push(state.notation!);
    for (const event of state.events) {
      if (event.type === 'capture') {
        const type = event.piece.baseType ?? event.piece.type;
        captures[type] = (captures[type] ?? 0) + 1;
      }
    }
    if (state.pos.movesLeft === variant.turn.movesPerTurn && isInCheck(state.pos, state.pos.sideToMove)) {
      checks += 1;
    }
    if (options.checkInvariants !== false) {
      const violations = invariantViolations(state.pos, previous.pos, state.events);
      if (violations.length > 0) {
        throw new Error(
          `Invariant violated at ply ${state.ply} (${state.notation}): ${violations.join('; ')}\nMoves: ${moves.join(' ')}`,
        );
      }
    }
    options.onState?.(state);
  }

  return {
    variantId: variant.id,
    result: state.result,
    reason: state.result?.reason ?? 'move-limit',
    plies: state.ply,
    moves,
    captures,
    checks,
    finalState: state,
  };
}

export interface Stats {
  games: number;
  finished: number;
  byReason: Record<string, number>;
  /** Wins per side. */
  wins: Record<string, number>;
  draws: number;
  unfinished: number;
  avgPlies: number;
  minPlies: number;
  maxPlies: number;
  captures: Record<string, number>;
  checks: number;
}

export function aggregate(records: readonly GameRecord[], variant: CompiledVariant): Stats {
  const stats: Stats = {
    games: records.length,
    finished: 0,
    byReason: {},
    wins: Object.fromEntries(variant.sides.map((s) => [s.id, 0])),
    draws: 0,
    unfinished: 0,
    avgPlies: 0,
    minPlies: records.length ? Infinity : 0,
    maxPlies: 0,
    captures: {},
    checks: 0,
  };
  for (const record of records) {
    stats.byReason[record.reason] = (stats.byReason[record.reason] ?? 0) + 1;
    if (record.result === null) stats.unfinished++;
    else {
      stats.finished++;
      if (record.result.winner === null) stats.draws++;
      else for (const side of record.result.winner) stats.wins[side] = (stats.wins[side] ?? 0) + 1;
    }
    stats.avgPlies += record.plies;
    stats.minPlies = Math.min(stats.minPlies, record.plies);
    stats.maxPlies = Math.max(stats.maxPlies, record.plies);
    stats.checks += record.checks;
    for (const [type, count] of Object.entries(record.captures)) {
      stats.captures[type] = (stats.captures[type] ?? 0) + count;
    }
  }
  stats.avgPlies = records.length ? stats.avgPlies / records.length : 0;
  return stats;
}

function percent(part: number, total: number): string {
  return total === 0 ? '  0%' : `${((100 * part) / total).toFixed(0).padStart(3)}%`;
}

/** A plain-text report. */
export function formatStats(stats: Stats, variant: CompiledVariant, title = variant.name): string {
  const lines = [`${title}: ${stats.games} games, ${stats.finished} finished`];
  for (const side of variant.sides) {
    lines.push(`  ${side.name.padEnd(8)} wins ${percent(stats.wins[side.id] ?? 0, stats.games)}`);
  }
  lines.push(`  draws    ${percent(stats.draws, stats.games)}`);
  if (stats.unfinished) lines.push(`  cut off  ${percent(stats.unfinished, stats.games)} (move limit)`);
  const reasons = Object.entries(stats.byReason).sort((a, b) => b[1] - a[1]);
  lines.push(`  endings: ${reasons.map(([reason, n]) => `${reason} ${n}`).join(', ')}`);
  lines.push(
    `  length: ${stats.avgPlies.toFixed(0)} plies on average (min ${stats.minPlies}, max ${stats.maxPlies}); ${stats.checks} checks`,
  );
  const captures = Object.entries(stats.captures).sort((a, b) => b[1] - a[1]);
  if (captures.length) {
    lines.push(`  captured: ${captures.map(([type, n]) => `${type} ${n}`).join(', ')}`);
  }
  return lines.join('\n');
}
