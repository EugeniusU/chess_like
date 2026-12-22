import { describe, expect, it } from 'vitest';
import { createAi, seededRandom } from '@chesslike/ai';
import { listVariants, registry } from '@chesslike/variants';
import type { AiKind } from '@chesslike/ai';
import { aggregate, formatStats, runGame } from './index';
import type { Controller } from './index';

function aiControllers(variantId: string, kinds: Record<string, AiKind>, seed: number, extra: { depth?: number; timeMs?: number } = {}): Record<string, Controller> {
  const variant = registry.get(variantId)!.variant;
  const controllers: Record<string, Controller> = {};
  variant.sides.forEach((side, index) => {
    const ai = createAi({ kind: kinds[side.id] ?? 'greedy', ...extra });
    const random = seededRandom(seed + index * 7919);
    controllers[side.id] = { name: ai.label, choose: (ctx) => ai.choose({ state: ctx.state, random }) };
  });
  return controllers;
}

describe('end-to-end: AI versus AI', () => {
  for (const variant of listVariants()) {
    it(`${variant.id}: every game finishes without breaking invariants`, async () => {
      for (let game = 0; game < 2; game++) {
        const record = await runGame({
          variant,
          controllers: aiControllers(variant.id, { white: 'greedy', black: 'greedy' }, 100 + game),
          // Weak AI can shuffle for a long time; the fifty-move rule ends every game eventually.
          maxPlies: 1500,
        });
        expect(record.result, `${variant.id} game ${game}`).not.toBeNull();
        expect(record.reason).not.toBe('move-limit');
        expect(record.moves).toHaveLength(record.plies);
      }
    });
  }

  it('a searching side beats a random side on classic chess', async () => {
    const variant = registry.get('classic')!.variant;
    const records = [];
    for (let game = 0; game < 4; game++) {
      records.push(
        await runGame({
          variant,
          controllers: aiControllers('classic', { white: 'search', black: 'random' }, 500 + game, { depth: 2, timeMs: 400 }),
          maxPlies: 300,
        }),
      );
    }
    const stats = aggregate(records, variant);
    expect(stats.wins.white).toBeGreaterThanOrEqual(3);
    expect(stats.finished).toBe(4);
  });

  it('a controller that plays illegally is reported with the move list', async () => {
    const variant = registry.get('classic')!.variant;
    const cheater: Controller = { name: 'cheater', choose: () => ({ kind: 'pass' }) };
    await expect(
      runGame({ variant, controllers: { white: cheater, black: aiControllers('classic', { black: 'random' }, 1).black! } }),
    ).rejects.toThrow(/Illegal move/);
  });

  it('statistics aggregate correctly', () => {
    const variant = registry.get('classic')!.variant;
    const record = { variantId: 'classic', result: { winner: ['white' as const], reason: 'checkmate' as const }, reason: 'checkmate', plies: 10, moves: [], captures: { pawn: 2 }, checks: 1, finalState: null as never };
    const stats = aggregate([record, { ...record, result: null, reason: 'move-limit', plies: 600 }], variant);
    expect(stats.games).toBe(2);
    expect(stats.finished).toBe(1);
    expect(stats.wins.white).toBe(1);
    expect(stats.unfinished).toBe(1);
    expect(stats.avgPlies).toBe(305);
    expect(stats.captures.pawn).toBe(4);
    expect(formatStats(stats, variant)).toMatch(/White\s+wins\s+50%/);
  });
});
