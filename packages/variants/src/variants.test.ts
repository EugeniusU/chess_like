import { describe, expect, it } from 'vitest';
import { createGame, invariantViolations, playMove, thinVariant, variantCards } from '@chesslike/engine';
import type { VariantDef } from '@chesslike/engine';
import { RAW, listVariants, registry } from './index';

const sortKeys = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sortKeys)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]),
        )
      : value;

describe('shipped variants', () => {
  it('compile without errors', () => {
    expect(listVariants().map((v) => v.id).sort()).toEqual([
      'classic', 'double-move', 'grand-16', 'king-of-the-hill', 'minefield', 'mini', 'pool', 'right-to-pass', 'shapeshifters', 'three-check',
      'warp-knights',
    ]);
  });

  it('have no lint warnings', () => {
    const warnings = [...registry.values()].flatMap((entry) => entry.issues.map((i) => `${entry.variant.id}: ${i.message}`));
    expect(warnings).toEqual([]);
  });

  it('each start with legal moves and a short, valid definition', () => {
    for (const v of listVariants()) {
      const game = createGame(v);
      expect(game.legal.length, v.id).toBeGreaterThan(0);
      expect(game.result, v.id).toBeNull();
      expect(v.name.length, v.id).toBeGreaterThan(2);
      expect(v.description, v.id).toBeTruthy();
    }
  });

  it('variants derived from classic really only state their differences', () => {
    for (const id of ['three-check', 'king-of-the-hill', 'double-move', 'warp-knights', 'shapeshifters', 'minefield', 'pool', 'right-to-pass']) {
      const def = registry.get(id)!.variant.def;
      expect(def.extends, id).toBe('classic');
      expect(def.basedOn?.id, id).toBe('classic');
    }
  });

  it('play random games without breaking invariants', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (const v of listVariants()) {
      for (let game = 0; game < 3; game++) {
        let state = createGame(v);
        for (let ply = 0; ply < 120 && state.result === null; ply++) {
          const previous = state;
          state = playMove(previous, state.legal[Math.floor(random() * state.legal.length)]!);
          expect(invariantViolations(state.pos, previous.pos, state.events), `${v.id} ply ${state.ply}`).toEqual([]);
        }
      }
    }
  });

  it('the editor saves every derived variant exactly as it ships', () => {
    const classic = registry.get('classic')!.variant.def;
    const derived = listVariants().filter((v) => v.id !== 'classic');
    for (const v of derived) {
      const identity = { id: v.id, name: v.name, description: v.description, version: v.version };
      expect(sortKeys(thinVariant(classic, v.def as VariantDef, identity)), v.id).toEqual(sortKeys(RAW[v.id]));
    }
  });

  it('every shipped variant has complete rule cards', () => {
    for (const v of listVariants()) {
      const cards = variantCards(v.def);
      expect(cards.length, v.id).toBeGreaterThan(8);
      for (const card of cards) {
        expect(card.text, `${v.id}: ${card.title}`).toMatch(/\.$/);
        expect(card.title.length, v.id).toBeGreaterThan(0);
      }
    }
  });

  it('exercise every block: each probe variant offers its special move at the start', () => {
    const notations = (id: string) => {
      const g = createGame(registry.get(id)!.variant);
      return g.legal.map((m) => JSON.stringify(m));
    };
    expect(notations('warp-knights').some((m) => m.includes('"ability":"warp"'))).toBe(true);
    expect(notations('shapeshifters').some((m) => m.includes('"ability":"morph"'))).toBe(true);
    expect(notations('double-move').length).toBe(20);
    expect(notations('right-to-pass').some((m) => m.includes('"kind":"pass"'))).toBe(true);
    const mini = createGame(registry.get('mini')!.variant);
    expect(mini.legal.length).toBeGreaterThan(0);
    expect(registry.get('grand-16')!.variant.size).toBe(256);
    expect(registry.get('minefield')!.variant.initialMods?.filter(Boolean).length).toBe(4);
    expect(registry.get('pool')!.variant.rule.reservePool).toEqual({ forbidImmobileDrop: true });
  });
});
