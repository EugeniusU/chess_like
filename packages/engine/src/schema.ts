/**
 * Variant format (v1): the schema.
 *
 * A variant is data. This file is the single place that defines what an author may write.
 * Unknown keys are errors so that typos are caught when a file is loaded.
 */
import { z } from 'zod';

export const SPEC_VERSION = 1 as const;

const Id = z.string().regex(/^[a-z][a-z0-9-]*$/, 'Expected a lowercase id such as "royal-safety"');
const Cell = z.string().regex(/^[a-z][1-9]\d*$/, 'Expected a cell such as "e4"');
const CellOrRange = z.string().regex(
  /^[a-z][1-9]\d*(\.\.[a-z][1-9]\d*)?$/,
  'Expected a cell such as "e4" or a range such as "a2..h3"',
);

const Direction = z.enum([
  'forward',
  'backward',
  'left',
  'right',
  'forwardLeft',
  'forwardRight',
  'backLeft',
  'backRight',
]);
const Directions = z.union([z.enum(['orthogonal', 'diagonal', 'all']), z.array(Direction).min(1)]);
const CaptureMode = z.enum(['both', 'none', 'only']);

/** How a piece can reach cells. `dx`/`dy` are resolved per side at compile time. */
export const MovePatternSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('steps'),
    directions: Directions,
    distance: z.union([z.number().int().min(1).max(64), z.literal('slide')]).default(1),
    captures: CaptureMode.default('both'),
    onlyIfNeverMoved: z.boolean().default(false),
    jumpOver: z.array(z.string().min(1)).default([]),
  }),
  z.strictObject({
    type: z.literal('leap'),
    offsets: z.array(z.tuple([z.number().int(), z.number().int()])).min(1),
    captures: CaptureMode.default('both'),
  }),
  z.strictObject({ type: z.literal('anyEmpty') }),
]);

export const ZoneSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('lastRanks'), count: z.number().int().min(1).default(1) }),
  z.strictObject({ type: z.literal('rectangle'), from: Cell, to: Cell }),
  z.strictObject({ type: z.literal('cells'), cells: z.array(Cell).min(1) }),
]);

export const AbilitySchema = z.discriminatedUnion('type', [
  z.strictObject({
    id: Id,
    name: z.string().min(1).optional(),
    type: z.literal('transform'),
    into: z.array(Id).min(1),
    uses: z.number().int().min(1).default(1),
  }),
  z.strictObject({
    id: Id,
    name: z.string().min(1).optional(),
    type: z.literal('teleport'),
    uses: z.number().int().min(1).default(1),
  }),
]);

export const PieceDefSchema = z.strictObject({
  name: z.string().min(1).optional(),
  symbol: z.string().regex(/^[A-Z]$/, 'Expected one capital letter').optional(),
  value: z.number().int().min(0).default(100),
  royal: z.boolean().default(false),
  move: z.array(MovePatternSchema).default([]),
  promote: z
    .strictObject({ zone: ZoneSchema, to: z.array(Id).min(1), optional: z.boolean().default(false) })
    .optional(),
  abilities: z.array(AbilitySchema).default([]),
});

/** Named presets. An object form carries parameters; later rules override earlier ones of the same kind. */
export const RuleSchema = z.union([
  z.enum([
    'royal-safety',
    'castling',
    'en-passant',
    'fifty-move',
    'threefold-repetition',
    'reserve-pool',
    'mines',
  ]),
  z.strictObject({ castling: z.strictObject({ rook: Id }) }),
  z.strictObject({ 'fifty-move': z.strictObject({ plies: z.number().int().min(2) }) }),
  z.strictObject({ 'reserve-pool': z.strictObject({ forbidImmobileDrop: z.boolean().default(false) }) }),
  z.strictObject({ winOnChecks: z.number().int().min(1) }),
  z.strictObject({ kingOfTheHill: ZoneSchema }),
  z.strictObject({ stalemate: z.enum(['draw', 'loss']) }),
]);

/** Raw building blocks: a trigger fires effects when an event happens and its condition holds. */
export const TriggerSchema = z.strictObject({
  on: z.literal('enterCell'),
  if: z.strictObject({ cellHas: z.string().min(1) }),
  do: z
    .array(z.union([z.literal('removePiece'), z.strictObject({ removeModifier: z.string().min(1) })]))
    .min(1),
});

const SideSetup = z.strictObject({ mirror: Id.optional() }).catchall(z.array(CellOrRange).min(1));

export const VariantSchema = z.strictObject({
  specVersion: z.number().int().min(1).max(SPEC_VERSION).default(1),
  id: Id,
  version: z.string().min(1).default('0.0.0'),
  name: z.string().min(1),
  description: z.string().optional(),
  author: z.string().optional(),
  extends: Id.optional(),
  basedOn: z.strictObject({ id: Id, version: z.string().min(1) }).optional(),

  board: z
    .strictObject({
      geometry: z.literal('square').default('square'),
      files: z.number().int().min(2).max(26),
      ranks: z.number().int().min(2).max(99),
      modifiers: z.record(z.string().min(1), z.array(Cell)).default({}),
    })
    .optional(),

  sides: z
    .array(
      z.strictObject({
        id: Id,
        name: z.string().min(1).optional(),
        forward: z.enum(['up', 'down']).default('up'),
      }),
    )
    .min(2),

  turnOrder: z.array(Id).optional(),
  teams: z.array(z.array(Id).min(1)).optional(),
  pieces: z.record(Id, PieceDefSchema).optional(),
  setup: z.record(Id, SideSetup).optional(),

  turn: z
    .strictObject({
      movesPerTurn: z.number().int().min(1).default(1),
      pass: z.enum(['never', 'always', 'whenStuck']).default('never'),
      samePieceTwice: z.boolean().default(true),
    })
    .optional(),

  rules: z.array(RuleSchema).optional(),
  triggers: z.array(TriggerSchema).optional(),
});

type ParsedVariant = z.output<typeof VariantSchema>;

type ResolvedKeys = {
  [K in 'board' | 'pieces' | 'setup' | 'turn' | 'turnOrder' | 'teams' | 'rules' | 'triggers']: NonNullable<
    ParsedVariant[K]
  >;
};

/** A variant after `extends` is resolved and defaults are filled: every part is present. */
export type VariantDef = Omit<ParsedVariant, keyof ResolvedKeys> & ResolvedKeys;
/** What an author writes: parts may be omitted when the variant extends another one. */
export type VariantInput = z.input<typeof VariantSchema>;
/** A parsed definition before resolution. */
export type VariantData = ParsedVariant;
export type MovePattern = z.output<typeof MovePatternSchema>;
export type Zone = z.output<typeof ZoneSchema>;
export type Ability = z.output<typeof AbilitySchema>;
export type PieceDef = z.output<typeof PieceDefSchema>;
export type Rule = z.output<typeof RuleSchema>;
export type Trigger = z.output<typeof TriggerSchema>;
export type SideSetup = z.output<typeof SideSetup>;
