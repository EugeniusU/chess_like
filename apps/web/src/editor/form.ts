/**
 * The preset level of the editor, as pure edits of a whole (resolved) definition. The preset
 * table and its helpers come from the engine; this file only adds the edits the form makes.
 */
import { readParam, setRule } from '@chesslike/engine';
import type { Rule, RulePreset, ValidationIssue, VariantDef, Zone } from '@chesslike/engine';

export interface Identity {
  id: string;
  name: string;
  /** Empty means none. */
  description: string;
  version: string;
}

/** What the identity fields show. */
export function identityOf(whole: VariantDef): Identity {
  return { id: whole.id, name: whole.name, description: whole.description ?? '', version: whole.version };
}

export function withIdentity(whole: VariantDef, patch: Partial<Identity>): VariantDef {
  const next: VariantDef = { ...whole, ...patch };
  if (next.description === '') delete next.description;
  return next;
}

/** Limits the schema puts on a board. */
export const BOARD_LIMITS = { files: [2, 26], ranks: [2, 99] } as const;

export function withBoard(whole: VariantDef, size: { files: number; ranks: number }): VariantDef {
  return { ...whole, board: { ...whole.board, ...size } };
}

export function withTurn(
  whole: VariantDef,
  key: 'movesPerTurn' | 'pass' | 'samePieceTwice',
  value: number | boolean | string,
): VariantDef {
  return { ...whole, turn: { ...whole.turn, [key]: value } };
}

export function withRules(whole: VariantDef, rules: Rule[]): VariantDef {
  return { ...whole, rules };
}

/**
 * The values of a rule's parameters, by parameter path. A rule that is written as a plain name
 * (and a rule that is off) has the preset's default values.
 */
export function ruleValues(rules: readonly Rule[], preset: RulePreset): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const rule = rules.find((candidate) => candidate === preset.name || (typeof candidate !== 'string' && preset.name in candidate));
  const source = rule === undefined ? preset.defaultRule : rule;
  for (const param of preset.params) out[param.path] = readParam(source, preset.name, param) ?? readParam(preset.defaultRule, preset.name, param);
  return out;
}

/** Switches a preset rule on (with the given parameter values) or off. Later rules win. */
export function withRule(
  whole: VariantDef,
  preset: RulePreset,
  enabled: boolean,
  values: Record<string, unknown> = {},
): VariantDef {
  return withRules(whole, setRule(whole.rules, preset, enabled, values));
}

/** The id pattern of the schema. */
export const ID_PATTERN = /^[a-z][a-z0-9-]*$/;

/** A cell name such as "e4", or null. Whether it is on the board is for the engine to say. */
export function cellName(text: string): string | null {
  const name = text.trim().toLowerCase();
  return /^[a-z][1-9]\d*$/.test(name) ? name : null;
}

/** The zone of the King of the hill rule, as the form edits it. */
export function kingOfTheHillZone(rules: readonly Rule[]): Zone | null {
  const rule = rules.find((candidate) => typeof candidate !== 'string' && 'kingOfTheHill' in candidate);
  return rule !== undefined && typeof rule !== 'string' ? rule.kingOfTheHill : null;
}

/** The issues the engine reports for a path, or all of them. */
export function issuesAt(issues: readonly ValidationIssue[], path: string): ValidationIssue[] {
  return issues.filter((issue) => issue.path === path);
}
