/**
 * The preset level of the editor: every named rule and turn option with its parameters, as data.
 * The editor builds its form from this table; the cards describe the same rules in words.
 */
import type { Rule, VariantDef } from './schema';

export type ParamType = 'number' | 'boolean' | 'enum' | 'piece' | 'zone';

export interface ParamSpec {
  /** Path inside the rule's value; empty means the value itself. */
  path: string;
  label: string;
  type: ParamType;
  min?: number;
  max?: number;
  options?: readonly string[];
  description: string;
}

export interface RulePreset {
  /** The name as it appears in the rules list: a string rule, or the key of an object rule. */
  name: string;
  label: string;
  description: string;
  /** The rule as it is written when switched on. */
  defaultRule: Rule;
  params: ParamSpec[];
}

export const RULE_PRESETS: readonly RulePreset[] = [
  {
    name: 'royal-safety',
    label: 'Royal safety',
    description: 'A side may not leave its royal piece attacked, or without any royal piece.',
    defaultRule: 'royal-safety',
    params: [],
  },
  {
    name: 'castling',
    label: 'Castling',
    description: "The royal may castle once with each piece of a kind that has never moved, on the royal's rank.",
    defaultRule: { castling: { rook: 'rook' } },
    params: [
      { path: 'rook', label: 'Castling piece', type: 'piece', description: 'Which piece type castles with the royal.' },
    ],
  },
  {
    name: 'en-passant',
    label: 'En passant',
    description: 'A piece that just made a double step may be captured as if it had moved one step.',
    defaultRule: 'en-passant',
    params: [],
  },
  {
    name: 'fifty-move',
    label: 'Fifty-move rule',
    description: 'A draw after a number of plies without a capture or a pawn move.',
    defaultRule: { 'fifty-move': { plies: 100 } },
    params: [
      { path: 'plies', label: 'Plies without progress', type: 'number', min: 2, max: 1000, description: 'One ply is one move by one side.' },
    ],
  },
  {
    name: 'threefold-repetition',
    label: 'Threefold repetition',
    description: 'A draw when the same position occurs three times.',
    defaultRule: 'threefold-repetition',
    params: [],
  },
  {
    name: 'reserve-pool',
    label: 'Pool',
    description: "Captured pieces go to the capturing side's pool and may be dropped back instead of moving.",
    defaultRule: { 'reserve-pool': { forbidImmobileDrop: false } },
    params: [
      { path: 'forbidImmobileDrop', label: 'No immobile drops', type: 'boolean', description: 'A piece may not be dropped where it would have no move.' },
    ],
  },
  {
    name: 'mines',
    label: 'Mines',
    description: 'A piece that arrives on a mined cell is destroyed, and the mine is spent.',
    defaultRule: 'mines',
    params: [],
  },
  {
    name: 'winOnChecks',
    label: 'Win on checks',
    description: 'Give check a number of times to win.',
    defaultRule: { winOnChecks: 3 },
    params: [{ path: '', label: 'Checks needed', type: 'number', min: 1, max: 20, description: 'How many checks win the game.' }],
  },
  {
    name: 'kingOfTheHill',
    label: 'King of the hill',
    description: 'End your turn with the royal inside the zone to win.',
    defaultRule: { kingOfTheHill: { type: 'rectangle', from: 'd4', to: 'e5' } },
    params: [{ path: '', label: 'Zone', type: 'zone', description: 'The squares that win the game.' }],
  },
  {
    name: 'stalemate',
    label: 'Stalemate counts as',
    description: 'What happens to a side with no legal move that is not in check.',
    defaultRule: { stalemate: 'draw' },
    params: [{ path: '', label: 'Result', type: 'enum', options: ['draw', 'loss'], description: 'A draw, or a loss for the stuck side.' }],
  },
];

export interface TurnParam extends ParamSpec {
  default: number | boolean | string;
}

export const TURN_PARAMS: readonly TurnParam[] = [
  { path: 'movesPerTurn', label: 'Moves per turn', type: 'number', min: 1, max: 8, default: 1, description: 'How many moves a side makes before the turn passes.' },
  { path: 'pass', label: 'Passing', type: 'enum', options: ['never', 'always', 'whenStuck'], default: 'never', description: 'Whether a side may skip a move instead of playing.' },
  { path: 'samePieceTwice', label: 'Same piece twice', type: 'boolean', default: true, description: 'Within one turn, may a piece move more than once?' },
];

function isNamed(rule: Rule, name: string): boolean {
  return rule === name || (typeof rule !== 'string' && name in rule);
}

export function ruleEnabled(rules: readonly Rule[], name: string): boolean {
  return rules.some((rule) => isNamed(rule, name));
}

/** The rule object of a name (for string rules, the string itself), or undefined. */
export function findRule(rules: readonly Rule[], name: string): Rule | undefined {
  return rules.find((rule) => isNamed(rule, name));
}

/** Reads a parameter along its path from a rule's value. */
export function readParam(rule: Rule, name: string, param: ParamSpec): unknown {
  let value: unknown = typeof rule === 'string' ? rule : (rule as Record<string, unknown>)[name];
  for (const step of param.path.split('.').filter(Boolean)) {
    if (value === null || typeof value !== 'object') return undefined;
    value = (value as Record<string, unknown>)[step];
  }
  return value;
}

/** A new rules list with the preset switched on (parameters applied) or off. Later rules win. */
export function setRule(
  rules: readonly Rule[],
  preset: RulePreset,
  enabled: boolean,
  values: Record<string, unknown> = {},
): Rule[] {
  const rest = rules.filter((rule) => !isNamed(rule, preset.name));
  if (!enabled) return rest;
  const rule = JSON.parse(JSON.stringify(preset.defaultRule)) as Record<string, unknown> | string;
  if (typeof rule !== 'string') {
    for (const param of preset.params) {
      const value = values[param.path];
      if (value === undefined) continue;
      const steps = param.path.split('.').filter(Boolean);
      if (steps.length === 0) {
        rule[preset.name] = value;
        continue;
      }
      let target = rule[preset.name] as Record<string, unknown>;
      for (const step of steps.slice(0, -1)) {
        if (typeof target[step] !== 'object' || target[step] === null) target[step] = {};
        target = target[step] as Record<string, unknown>;
      }
      target[steps[steps.length - 1]!] = value;
    }
  }
  return [...rest, rule as Rule];
}

/** Every rule that no preset describes (raw blocks the form does not cover). */
export function customRules(rules: readonly Rule[]): Rule[] {
  return rules.filter((rule) => {
    const name = typeof rule === 'string' ? rule : Object.keys(rule)[0] ?? '';
    return !RULE_PRESETS.some((preset) => preset.name === name);
  });
}

/** The default turn options, as the schema fills them. */
export function turnParamValue(def: Pick<VariantDef, 'turn'>, param: TurnParam): number | boolean | string {
  return (def.turn as Record<string, unknown>)[param.path] as number | boolean | string;
}
