import { describe, expect, it } from 'vitest';
import { createGame, playMove } from '@chesslike/engine';
import { createAi, seededRandom } from './index';
import type { GameState } from '@chesslike/engine';
import { registry } from '@chesslike/variants';

const chess = registry.get('classic')!.variant;

function choose(kind: 'random' | 'greedy' | 'search', state: GameState, seed = 1, extra: { depth?: number; timeMs?: number } = {}) {
  return createAi({ kind, ...extra }).choose({ state, random: seededRandom(seed) });
}

describe('AI controllers', () => {
  it('only return legal moves', () => {
    for (const kind of ['random', 'greedy', 'search'] as const) {
      const state = createGame(chess);
      expect(state.legal).toContainEqual(choose(kind, state));
    }
  });

  it('seeded randomness is reproducible', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });

  it('random and greedy are deterministic for a seed', () => {
    const state = createGame(chess);
    expect(choose('random', state, 9)).toEqual(choose('random', state, 9));
    expect(choose('greedy', state, 9)).toEqual(choose('greedy', state, 9));
  });

  it('search finds a mate in one', () => {
    const state = createGame(chess, {
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    });
    const move = choose('search', state, 3, { depth: 3, timeMs: 2000 });
    expect(move).toMatchObject({ kind: 'move', from: chess.cellNames.indexOf('h5'), to: chess.cellNames.indexOf('f7') });
  });

  it('greedy and search do not hang the queen', () => {
    const state = createGame(chess, { fen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1' });
    const d8 = chess.cellNames.indexOf('d8');
    for (const kind of ['greedy', 'search'] as const) {
      const move = choose(kind, state, 5, { depth: 3, timeMs: 2000 });
      expect(move.kind === 'move' && move.to === d8, kind).toBe(false);
    }
  });

  it('search takes a free piece', () => {
    const state = createGame(chess, { fen: 'r3k3/8/8/8/8/8/8/R3K3 w - - 0 1' });
    const move = choose('search', state, 2, { depth: 3, timeMs: 2000 });
    expect(move).toMatchObject({ kind: 'move', to: chess.cellNames.indexOf('a8') });
  });

  it('choose() only picks moves ranked within the margin of the best', () => {
    const state = createGame(chess, { fen: '4k3/8/8/8/3n4/8/8/3QK3 w - - 0 1' });
    const ai = createAi({ kind: 'search', depth: 2, timeMs: 2000, margin: 15 });
    const ranked = ai.rank(state);
    const best = ranked[0]!.score;
    const allowed = new Set(ranked.filter((r) => r.score >= best - 15).map((r) => JSON.stringify(r.move)));
    for (let seed = 0; seed < 20; seed++) {
      const move = ai.choose({ state, random: seededRandom(seed) });
      expect(allowed.has(JSON.stringify(move))).toBe(true);
    }
    expect(best).toBeGreaterThanOrEqual(890);
  });

  it('plays a whole game on a variant with several moves per turn', () => {
    const variant = registry.get('double-move')!.variant;
    const white = createAi({ kind: 'greedy' });
    const black = createAi({ kind: 'greedy' });
    const random = seededRandom(11);
    let state = createGame(variant);
    while (state.result === null && state.ply < 200) {
      const controller = state.pos.sideToMove === 'white' ? white : black;
      state = playMove(state, controller.choose({ state, random }));
    }
    expect(state.ply).toBeLessThan(200);
    expect(state.result).not.toBeNull();
  });
});
