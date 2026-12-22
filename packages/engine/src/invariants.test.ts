/**
 * Property-based tests: random seeded playouts on several derived variants must never break an
 * invariant, and every game must replay to the same position.
 */
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  invariantViolations,
  isInCheck,
  loadGame,
  playMove,
  royalAttacked,
  saveGame,
  createGame,
} from './index';
import type { CompiledVariant } from './compile';
import type { GameState } from './game';
import { moveToNotation } from './notation';
import { derive } from './testing';

/** mulberry32: a tiny seeded PRNG so that a failing seed is a repro. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fingerprint(state: GameState): string {
  const pos = state.pos;
  return JSON.stringify({
    cells: pos.cells,
    hands: pos.hands,
    mods: pos.mods,
    sideToMove: pos.sideToMove,
    movesLeft: pos.movesLeft,
    ep: pos.ep,
    halfmove: pos.halfmove,
    checks: pos.checks,
  });
}

const VARIANTS: [string, CompiledVariant][] = [
  ['classic', derive({})],
  ['double move', derive({ turn: { movesPerTurn: 2, samePieceTwice: false } })],
  ['pass always', derive({ rules: ['royal-safety', 'threefold-repetition', 'fifty-move'], turn: { pass: 'always' } })],
  ['teleport rooks', derive({ pieces: { rook: { move: [{ type: 'anyEmpty' }] } } })],
  [
    'transform and warp',
    derive({
      pieces: {
        knight: {
          abilities: [
            { id: 'morph', type: 'transform', into: ['rook', 'bishop', 'queen'], uses: 1 },
            { id: 'warp', type: 'teleport', uses: 2 },
          ],
        },
      },
    }),
  ],
  [
    'mines and walls',
    derive({
      rules: ['royal-safety', 'castling', 'en-passant', 'mines', 'threefold-repetition'],
      board: { modifiers: { mine: ['c4', 'f5', 'd6', 'e3'], wall: ['d5', 'e4'] } },
    }),
  ],
  ['reserve pool', derive({ rules: ['royal-safety', 'castling', 'en-passant', { 'reserve-pool': { forbidImmobileDrop: true } }] })],
  [
    'three checks and hill',
    derive({
      rules: ['royal-safety', { winOnChecks: 3 }, { kingOfTheHill: { type: 'rectangle', from: 'd4', to: 'e5' } }],
    }),
  ],
];

function playout(v: CompiledVariant, seed: number, maxPlies: number): GameState {
  const random = rng(seed);
  let state = createGame(v);
  for (let i = 0; i < maxPlies && state.result === null; i++) {
    const names = state.legal.map((m) => moveToNotation(state.pos, m));
    expect(new Set(names).size, 'notation must be unique').toBe(names.length);
    const previous = state;
    state = playMove(previous, state.legal[Math.floor(random() * state.legal.length)]!);
    const violations = invariantViolations(state.pos, previous.pos, state.events);
    expect(violations, `${v.name} seed ${seed} ply ${state.ply}`).toEqual([]);
    expect(isInCheck(state.pos, state.pos.sideToMove)).toBe(royalAttacked(state.pos, state.pos.sideToMove));
  }
  return state;
}

describe('random games keep every invariant', () => {
  for (const [name, v] of VARIANTS) {
    it(`${name}: 12 random games replay to the same position`, () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 0x7fffffff }), (seed) => {
          const end = playout(v, seed, 160);
          const replayed = loadGame(v, saveGame(end));
          return fingerprint(replayed) === fingerprint(end);
        }),
        { numRuns: 12 },
      );
    });
  }

  it('a playout with many seeds finds results of several kinds', () => {
    const reasons = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const end = playout(VARIANTS[0]![1], seed, 300);
      if (end.result) reasons.add(end.result.reason);
    }
    expect(reasons.size).toBeGreaterThanOrEqual(2);
  });
});
