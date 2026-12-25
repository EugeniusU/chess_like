/**
 * @chesslike/variants — the variants that ship with the app, as data, plus the registry that
 * compiles and lints them. Add a JSON file to ../variants and list it in RAW below.
 */
import { compileVariant, lintVariant } from '@chesslike/engine';
import type { CompiledVariant, Issue } from '@chesslike/engine';
import classic from '../variants/classic.json';
import doubleMove from '../variants/double-move.json';
import grand16 from '../variants/grand-16.json';
import kingOfTheHill from '../variants/king-of-the-hill.json';
import minefield from '../variants/minefield.json';
import mini from '../variants/mini.json';
import pool from '../variants/pool.json';
import rightToPass from '../variants/right-to-pass.json';
import shapeshifters from '../variants/shapeshifters.json';
import threeCheck from '../variants/three-check.json';
import warpKnights from '../variants/warp-knights.json';

export const RAW: Record<string, unknown> = {
  classic,
  'three-check': threeCheck,
  'king-of-the-hill': kingOfTheHill,
  'double-move': doubleMove,
  'warp-knights': warpKnights,
  shapeshifters,
  minefield,
  pool,
  'right-to-pass': rightToPass,
  mini,
  'grand-16': grand16,
};

export interface VariantEntry {
  variant: CompiledVariant;
  /** Lint warnings; errors never get this far because compilation throws. */
  issues: Issue[];
}

function build(): Map<string, VariantEntry> {
  const out = new Map<string, VariantEntry>();
  for (const id of Object.keys(RAW)) {
    const variant = compileVariant(RAW[id], { resolve: (base) => RAW[base] });
    if (variant.id !== id) throw new Error(`Variant file "${id}" declares id "${variant.id}".`);
    out.set(id, { variant, issues: lintVariant(variant) });
  }
  return out;
}

/** Every shipped variant, compiled and linted. */
export const registry: Map<string, VariantEntry> = build();

export function listVariants(): CompiledVariant[] {
  return [...registry.values()].map((entry) => entry.variant);
}

export function getVariant(id: string): CompiledVariant | undefined {
  return registry.get(id)?.variant;
}

/** Compiles and lints variant data that is not shipped with the app (imported or pasted by a user). */
export function compileUserVariant(raw: unknown): VariantEntry {
  const variant = compileVariant(raw, { resolve: (base) => RAW[base] });
  return { variant, issues: lintVariant(variant) };
}
