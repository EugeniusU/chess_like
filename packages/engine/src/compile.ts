/**
 * Compiler: turns a variant definition into tables the engine can use without re-interpreting
 * the data on every move. Also resolves `extends` and reports structural errors.
 */
import { cellName, expandCellRange, parseCell } from './cells';
import type { Ability, MovePattern, Trigger, VariantDef, Zone } from './schema';
import { VariantSchema } from './schema';

export interface Issue {
  level: 'error' | 'warning';
  message: string;
  path?: string;
}

export class VariantError extends Error {
  constructor(readonly issues: Issue[]) {
    super(
      `Invalid variant:\n${issues
        .filter((i) => i.level === 'error')
        .map((i) => `  - ${i.path ? `${i.path}: ` : ''}${i.message}`)
        .join('\n')}`,
    );
    this.name = 'VariantError';
  }
}

const error = (path: string, message: string): Issue => ({ level: 'error', path, message });
const warning = (path: string, message: string): Issue => ({ level: 'warning', path, message });

/* ---------------------------------- types ---------------------------------- */

export interface SideInfo {
  id: string;
  name: string;
  index: number;
  /** +1 towards higher ranks, -1 towards lower ranks. */
  forward: 1 | -1;
  /** Index into per-orientation tables: 0 = forward "up", 1 = forward "down". */
  orient: 0 | 1;
  team: number;
}

export interface CompiledPattern {
  type: 'steps' | 'leap' | 'anyEmpty';
  dx: number[];
  dy: number[];
  /** Maximum number of steps; Infinity for sliding patterns. */
  distance: number;
  canMove: boolean;
  canCapture: boolean;
  onlyIfNeverMoved: boolean;
  /** Passes over wall cells. */
  jumpOver: boolean;
}

export interface CompiledAbility {
  id: string;
  name: string;
  type: 'transform' | 'teleport';
  into: string[];
  uses: number;
}

export type ZonePredicate = (cell: number, side: SideInfo) => boolean;

export interface CompiledPiece {
  id: string;
  name: string;
  symbol: string;
  value: number;
  royal: boolean;
  /** Patterns per orientation (0 = forward up, 1 = forward down). */
  patterns: [CompiledPattern[], CompiledPattern[]];
  promoteTo: string[];
  promoteOptional: boolean;
  promoteZone: ZonePredicate | null;
  abilities: CompiledAbility[];
  /** Has a never-moved double step, which en-passant applies to. */
  hasDoubleStep: boolean;
  /** Has any pattern that depends on never having moved; such flags belong in position keys. */
  hasNeverMovedPattern: boolean;
}

export interface SetupPiece {
  type: string;
  side: string;
  cell: number;
}

export interface AttackEntry {
  type: string;
  maxDist: number;
  onlyIfNeverMoved: boolean;
  jumpOver: boolean;
}

/** One direction from which pieces can reach a cell: an attacker stands at target - k·(dx, dy). */
export interface AttackDir {
  dx: number;
  dy: number;
  maxDist: number;
  /** Longest reach among entries that jump over walls. */
  maxJump: number;
  entries: AttackEntry[];
}

export interface CompiledRules {
  royalSafety: boolean;
  castling: { rook: string } | null;
  enPassant: boolean;
  fiftyMove: number | null;
  threefold: boolean;
  reservePool: { forbidImmobileDrop: boolean } | null;
  winOnChecks: number | null;
  kingOfTheHill: ZonePredicate | null;
  stalemate: 'draw' | 'loss';
}

export interface CompiledVariant {
  def: VariantDef;
  id: string;
  name: string;
  version: string;
  description: string | undefined;
  files: number;
  ranks: number;
  size: number;
  cellNames: string[];
  sides: SideInfo[];
  side: Map<string, SideInfo>;
  turnOrder: string[];
  teams: string[][];
  teamOf: Record<string, number>;
  /** Enemy side ids per side (every side outside the side's team). */
  enemiesOf: Record<string, string[]>;
  pieces: Map<string, CompiledPiece>;
  setup: SetupPiece[];
  isWall: boolean[];
  /** Cell modifiers that can change during a game (mines), per cell. */
  initialMods: (string[] | null)[] | null;
  turn: { movesPerTurn: number; pass: 'never' | 'always' | 'whenStuck'; samePieceTwice: boolean };
  rule: CompiledRules;
  triggers: Trigger[];
  /** Number of royal pieces per side at the start. */
  initialRoyals: Record<string, number>;
  /** Ids of piece types with the royal flag. */
  royalTypes: Set<string>;
  /** Piece type ids in definition order, for compact position keys. */
  pieceOrder: string[];
  /** One more than the largest number of promotion options of any piece; sizes de-duplication keys. */
  maxPromoteKeys: number;
  /** Reverse attack lookup per orientation. */
  attack: [AttackDir[], AttackDir[]];
  /** Normalized direction lines of every sliding pattern, for pin detection. */
  slideLines: [number, number][];
  warnings: Issue[];
}

/* ------------------------------- inheritance ------------------------------- */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Objects merge by key; everything else (arrays included) is replaced. `null` removes a key. */
function deepMerge(base: unknown, over: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(over)) return over;
  const out: Record<string, unknown> = { ...base };
  for (const key of Object.keys(over)) {
    if (over[key] === null) delete out[key];
    else out[key] = deepMerge(base[key], over[key]);
  }
  return out;
}

function resolveInheritance(
  raw: unknown,
  resolve?: (id: string) => unknown,
): Record<string, unknown> {
  if (!isPlainObject(raw)) {
    throw new VariantError([error('variant', 'A variant must be a JSON object.')]);
  }
  const chain: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  if (typeof raw.extends === 'string' && raw.extends === raw.id) {
    throw new VariantError([error('extends', 'A variant cannot extend itself.')]);
  }
  let layer: Record<string, unknown> | undefined = raw;
  while (layer) {
    const id = typeof layer.id === 'string' ? layer.id : '(no id)';
    if (seen.has(id)) {
      throw new VariantError([error('extends', `Circular "extends" chain at "${id}".`)]);
    }
    seen.add(id);
    chain.push(layer);
    const base = typeof layer.extends === 'string' ? layer.extends : undefined;
    if (base === undefined) break;
    if (!resolve) {
      throw new VariantError([
        error('extends', `Variant "${id}" extends "${base}", but no resolver was provided.`),
      ]);
    }
    layer = (resolve(base) ?? undefined) as Record<string, unknown> | undefined;
    if (!layer) {
      throw new VariantError([
        error('extends', `Variant "${id}" extends unknown variant "${base}".`),
      ]);
    }
  }
  let merged: Record<string, unknown> = {};
  for (const current of chain.reverse()) {
    const { extends: _extends, id: _id, version: _version, description: _description, author: _author, basedOn: _basedOn, ...rest } = current;
    merged = deepMerge(merged, rest) as Record<string, unknown>;
  }
  // Identity always comes from the variant itself, never from its base.
  merged.id = raw.id;
  if (raw.version !== undefined) merged.version = raw.version;
  if (raw.description !== undefined) merged.description = raw.description;
  if (raw.author !== undefined) merged.author = raw.author;
  if (raw.basedOn !== undefined) merged.basedOn = raw.basedOn;
  if (raw.extends !== undefined) merged.extends = raw.extends;
  return merged;
}

function formatPath(path: PropertyKey[]): string {
  return path.reduce<string>((acc, segment) => {
    if (typeof segment === 'number') return `${acc}[${segment}]`;
    return acc ? `${acc}.${String(segment)}` : String(segment);
  }, '');
}

/* --------------------------------- compile --------------------------------- */

const BASE_VECTORS = {
  forward: [0, 1],
  backward: [0, -1],
  left: [-1, 0],
  right: [1, 0],
  forwardLeft: [-1, 1],
  forwardRight: [1, 1],
  backLeft: [-1, -1],
  backRight: [1, -1],
} as const;

type DirectionName = keyof typeof BASE_VECTORS;

function directionNames(
  directions: Extract<MovePattern, { type: 'steps' }>['directions'],
): DirectionName[] {
  if (Array.isArray(directions)) return directions;
  if (directions === 'orthogonal') return ['forward', 'backward', 'left', 'right'];
  if (directions === 'diagonal') return ['forwardLeft', 'forwardRight', 'backLeft', 'backRight'];
  return ['forward', 'backward', 'left', 'right', 'forwardLeft', 'forwardRight', 'backLeft', 'backRight'];
}

function compilePatterns(patterns: MovePattern[], orient: 0 | 1): CompiledPattern[] {
  const sign = orient === 0 ? 1 : -1;
  return patterns.map((pattern) => {
    if (pattern.type === 'anyEmpty') {
      return {
        type: 'anyEmpty',
        dx: [],
        dy: [],
        distance: 1,
        canMove: true,
        canCapture: false,
        onlyIfNeverMoved: false,
        jumpOver: true,
      };
    }
    if (pattern.type === 'leap') {
      return {
        type: 'leap',
        dx: pattern.offsets.map(([dx]) => dx * sign),
        dy: pattern.offsets.map(([, dy]) => dy * sign),
        distance: 1,
        canMove: pattern.captures !== 'only',
        canCapture: pattern.captures !== 'none',
        onlyIfNeverMoved: false,
        jumpOver: true,
      };
    }
    return {
      type: 'steps',
      dx: directionNames(pattern.directions).map((name) => BASE_VECTORS[name][0] * sign),
      dy: directionNames(pattern.directions).map((name) => BASE_VECTORS[name][1] * sign),
      distance: pattern.distance === 'slide' ? Infinity : pattern.distance,
      canMove: pattern.captures !== 'only',
      canCapture: pattern.captures !== 'none',
      onlyIfNeverMoved: pattern.onlyIfNeverMoved,
      jumpOver: pattern.jumpOver.includes('wall'),
    };
  });
}

function compileZone(
  zone: Zone,
  files: number,
  ranks: number,
  issues: Issue[],
  path: string,
): ZonePredicate {
  if (zone.type === 'lastRanks') {
    const count = Math.min(zone.count, ranks);
    return (cell, side) => {
      const rank = Math.floor(cell / files);
      return side.forward === 1 ? rank >= ranks - count : rank < count;
    };
  }
  if (zone.type === 'rectangle') {
    const from = parseCell(zone.from);
    const to = parseCell(zone.to);
    if (!from || !to) {
      issues.push(error(path, `"${zone.from}" or "${zone.to}" is not a cell.`));
      return () => false;
    }
    const f0 = Math.min(from.file, to.file);
    const f1 = Math.max(from.file, to.file);
    const r0 = Math.min(from.rank, to.rank);
    const r1 = Math.max(from.rank, to.rank);
    if (f1 >= files || r1 >= ranks) {
      issues.push(error(path, `The rectangle is not inside the ${files}×${ranks} board.`));
    }
    return (cell) => {
      const file = cell % files;
      const rank = Math.floor(cell / files);
      return file >= f0 && file <= f1 && rank >= r0 && rank <= r1;
    };
  }
  const cells = new Set<number>();
  zone.cells.forEach((name, i) => {
    const parsed = parseCell(name);
    if (!parsed || parsed.file >= files || parsed.rank >= ranks) {
      issues.push(error(`${path}.cells[${i}]`, `"${name}" is not on the ${files}×${ranks} board.`));
      return;
    }
    cells.add(parsed.rank * files + parsed.file);
  });
  return (cell) => cells.has(cell);
}

const MINE_TRIGGER: Trigger = {
  on: 'enterCell',
  if: { cellHas: 'mine' },
  do: ['removePiece', { removeModifier: 'mine' }],
};

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** Validates a parsed definition and precomputes the engine tables. */
export function finalizeVariant(def: VariantDef): CompiledVariant {
  const issues: Issue[] = [];
  const { files, ranks } = def.board;
  const size = files * ranks;

  const cellIndex = (name: string, path: string): number | null => {
    const parsed = parseCell(name);
    if (!parsed || parsed.file >= files || parsed.rank >= ranks) {
      issues.push(error(path, `"${name}" is not on the ${files}×${ranks} board.`));
      return null;
    }
    return parsed.rank * files + parsed.file;
  };

  // Sides
  const sides: SideInfo[] = [];
  const side = new Map<string, SideInfo>();
  def.sides.forEach((s, index) => {
    if (side.has(s.id)) {
      issues.push(error(`sides[${index}]`, `Duplicate side "${s.id}".`));
      return;
    }
    const info: SideInfo = {
      id: s.id,
      name: s.name ?? s.id,
      index,
      forward: s.forward === 'up' ? 1 : -1,
      orient: s.forward === 'up' ? 0 : 1,
      team: index,
    };
    sides.push(info);
    side.set(s.id, info);
  });

  // Turn order and teams
  const turnOrder = def.turnOrder ?? sides.map((s) => s.id);
  if (turnOrder.length !== sides.length) {
    issues.push(error('turnOrder', 'Every side must appear exactly once.'));
  }
  for (const id of turnOrder) {
    if (!side.has(id)) issues.push(error('turnOrder', `Unknown side "${id}".`));
  }
  if (new Set(turnOrder).size !== turnOrder.length) {
    issues.push(error('turnOrder', 'A side appears more than once.'));
  }
  const teams: string[][] = [];
  if (def.teams) {
    const assigned = new Set<string>();
    def.teams.forEach((team, t) => {
      const members: string[] = [];
      for (const id of team) {
        const info = side.get(id);
        if (!info) {
          issues.push(error(`teams[${t}]`, `Unknown side "${id}".`));
          continue;
        }
        if (assigned.has(id)) {
          issues.push(error(`teams[${t}]`, `Side "${id}" belongs to more than one team.`));
          continue;
        }
        info.team = t;
        assigned.add(id);
        members.push(id);
      }
      teams.push(members);
    });
    for (const info of sides) {
      if (!assigned.has(info.id)) {
        info.team = teams.length;
        teams.push([info.id]);
      }
    }
  } else {
    for (const info of sides) teams.push([info.id]);
  }
  const teamOf = Object.fromEntries(sides.map((s) => [s.id, s.team]));
  const enemiesOf = Object.fromEntries(
    sides.map((s) => [s.id, sides.filter((o) => o.team !== s.team).map((o) => o.id)]),
  );

  // Pieces
  const pieces = new Map<string, CompiledPiece>();
  for (const [id, p] of Object.entries(def.pieces)) {
    const abilities: CompiledAbility[] = [];
    const abilityIds = new Set<string>();
    p.abilities.forEach((a: Ability, i) => {
      if (abilityIds.has(a.id)) {
        issues.push(error(`pieces.${id}.abilities[${i}]`, `Duplicate ability id "${a.id}".`));
        return;
      }
      abilityIds.add(a.id);
      if (a.type === 'transform') {
        a.into.forEach((t, j) => {
          if (!def.pieces[t]) {
            issues.push(error(`pieces.${id}.abilities[${i}].into[${j}]`, `Unknown piece type "${t}".`));
          }
        });
      }
      abilities.push({
        id: a.id,
        name: a.name ?? (a.type === 'transform' ? 'Transform' : 'Teleport'),
        type: a.type,
        into: a.type === 'transform' ? [...a.into] : [],
        uses: a.uses,
      });
    });
    if (p.promote) {
      p.promote.to.forEach((t, i) => {
        if (!def.pieces[t]) {
          issues.push(error(`pieces.${id}.promote.to[${i}]`, `Unknown piece type "${t}".`));
        }
      });
    }
    pieces.set(id, {
      id,
      name: p.name ?? id,
      symbol: p.symbol ?? id[0]!.toUpperCase(),
      value: p.value,
      royal: p.royal,
      patterns: [compilePatterns(p.move, 0), compilePatterns(p.move, 1)],
      promoteTo: p.promote ? [...p.promote.to] : [],
      promoteOptional: p.promote?.optional ?? false,
      promoteZone: p.promote
        ? compileZone(p.promote.zone, files, ranks, issues, `pieces.${id}.promote.zone`)
        : null,
      abilities,
      hasDoubleStep: p.move.some(
        (m) => m.type === 'steps' && m.distance === 2 && m.onlyIfNeverMoved,
      ),
      hasNeverMovedPattern: p.move.some((m) => m.type === 'steps' && m.onlyIfNeverMoved),
    });
  }

  // Setup (mirror is resolved after the merge, so it follows the latest setup of the other side)
  const resolved: Record<string, Record<string, string[]>> = {};
  for (const info of sides) {
    const s = def.setup[info.id];
    if (!s) {
      issues.push(error(`setup.${info.id}`, 'Missing setup for this side.'));
      continue;
    }
    const { mirror, ...placements } = s;
    if (mirror === undefined) {
      resolved[info.id] = placements;
      continue;
    }
    if (mirror === info.id) {
      issues.push(error(`setup.${info.id}.mirror`, 'A side cannot mirror itself.'));
      continue;
    }
    const source = def.setup[mirror];
    if (!source || source.mirror !== undefined) {
      issues.push(
        error(`setup.${info.id}.mirror`, `"${mirror}" has no explicit setup to mirror.`),
      );
      continue;
    }
    const rotated: Record<string, string[]> = {};
    for (const [type, specs] of Object.entries(source)) {
      if (type === 'mirror' || typeof specs === 'string') continue;
      // Mirroring flips the ranks only: the mirrored army faces the original on the same files.
      rotated[type] = specs.flatMap(expandCellRange).map((name) => {
        const parsed = parseCell(name)!;
        return cellName(parsed.file, ranks - 1 - parsed.rank);
      });
    }
    resolved[info.id] = rotated;
  }
  const setup: SetupPiece[] = [];
  const occupied = new Map<number, string>();
  for (const info of sides) {
    const placements = resolved[info.id];
    if (!placements) continue;
    for (const [type, specs] of Object.entries(placements)) {
      if (!pieces.has(type)) {
        issues.push(error(`setup.${info.id}.${type}`, `Unknown piece type "${type}".`));
        continue;
      }
      specs.forEach((spec, i) => {
        const path = `setup.${info.id}.${type}[${i}]`;
        const names = expandCellRange(spec);
        if (names.length === 0) {
          issues.push(error(path, `"${spec}" is not a cell or a range.`));
          return;
        }
        for (const name of names) {
          const index = cellIndex(name, path);
          if (index === null) continue;
          const other = occupied.get(index);
          if (other !== undefined) {
            issues.push(error(path, `${name} is used twice: ${other} and ${info.id} ${type}.`));
            return;
          }
          occupied.set(index, `${info.id} ${type}`);
          setup.push({ type, side: info.id, cell: index });
        }
      });
    }
  }

  // Cell modifiers
  const isWall = new Array<boolean>(size).fill(false);
  let initialMods: (string[] | null)[] | null = null;
  for (const [name, cells] of Object.entries(def.board.modifiers)) {
    if (name !== 'wall' && name !== 'mine') {
      issues.push(warning(`board.modifiers.${name}`, `Unknown modifier "${name}"; it has no effect.`));
    }
    for (const cellName_ of cells) {
      const path = `board.modifiers.${name}`;
      const index = cellIndex(cellName_, path);
      if (index === null) continue;
      if (name === 'wall') {
        isWall[index] = true;
      } else {
        initialMods ??= new Array<string[] | null>(size).fill(null);
        initialMods[index] = [...(initialMods[index] ?? []), name];
      }
    }
  }
  const cellNames = Array.from({ length: size }, (_, i) => cellName(i % files, Math.floor(i / files)));
  for (const piece of setup) {
    if (isWall[piece.cell]) {
      issues.push(
        error(
          'setup',
          `${side.get(piece.side)?.name ?? piece.side} ${piece.type} stands on the wall at ${cellNames[piece.cell]}.`,
        ),
      );
    }
  }

  // Rules (later rules override earlier ones of the same kind)
  const rule: CompiledRules = {
    royalSafety: false,
    castling: null,
    enPassant: false,
    fiftyMove: null,
    threefold: false,
    reservePool: null,
    winOnChecks: null,
    kingOfTheHill: null,
    stalemate: 'draw',
  };
  let mines = false;
  def.rules.forEach((r, i) => {
    const path = `rules[${i}]`;
    if (r === 'royal-safety') rule.royalSafety = true;
    else if (r === 'castling') rule.castling = { rook: 'rook' };
    else if (r === 'en-passant') rule.enPassant = true;
    else if (r === 'fifty-move') rule.fiftyMove = 100;
    else if (r === 'threefold-repetition') rule.threefold = true;
    else if (r === 'reserve-pool') rule.reservePool = { forbidImmobileDrop: false };
    else if (r === 'mines') mines = true;
    else if ('castling' in r) rule.castling = { rook: r.castling.rook };
    else if ('fifty-move' in r) rule.fiftyMove = r['fifty-move'].plies;
    else if ('reserve-pool' in r) rule.reservePool = { forbidImmobileDrop: r['reserve-pool'].forbidImmobileDrop };
    else if ('winOnChecks' in r) rule.winOnChecks = r.winOnChecks;
    else if ('kingOfTheHill' in r) {
      rule.kingOfTheHill = compileZone(r.kingOfTheHill, files, ranks, issues, `${path}.kingOfTheHill`);
    } else if ('stalemate' in r) rule.stalemate = r.stalemate;
  });
  if (rule.castling && !pieces.has(rule.castling.rook)) {
    issues.push(error('rules', `Castling refers to unknown piece type "${rule.castling.rook}".`));
  }

  const triggers: Trigger[] = [...def.triggers];
  if (mines && !triggers.some((t) => t.on === 'enterCell' && t.if.cellHas === 'mine')) {
    triggers.push(MINE_TRIGGER);
  }

  const initialRoyals = Object.fromEntries(sides.map((s) => [s.id, 0]));
  const royalTypes = new Set<string>();
  for (const piece of pieces.values()) if (piece.royal) royalTypes.add(piece.id);
  for (const piece of setup) {
    if (royalTypes.has(piece.type)) initialRoyals[piece.side]! += 1;
  }

  // Reverse attack lookup and pin lines
  const attack: [Map<string, AttackDir>, Map<string, AttackDir>] = [new Map(), new Map()];
  for (const piece of pieces.values()) {
    for (const orient of [0, 1] as const) {
      for (const pattern of piece.patterns[orient]) {
        if (!pattern.canCapture) continue;
        for (let i = 0; i < pattern.dx.length; i++) {
          const dx = pattern.dx[i]!;
          const dy = pattern.dy[i]!;
          const key = `${dx},${dy}`;
          let dir = attack[orient].get(key);
          if (!dir) {
            dir = { dx, dy, maxDist: 0, maxJump: 0, entries: [] };
            attack[orient].set(key, dir);
          }
          dir.entries.push({
            type: piece.id,
            maxDist: pattern.distance,
            onlyIfNeverMoved: pattern.onlyIfNeverMoved,
            jumpOver: pattern.jumpOver,
          });
          dir.maxDist = Math.max(dir.maxDist, pattern.distance);
          if (pattern.jumpOver) dir.maxJump = Math.max(dir.maxJump, pattern.distance);
        }
      }
    }
  }
  const lineKeys = new Set<string>();
  for (const piece of pieces.values()) {
    for (const pattern of piece.patterns[0]) {
      if (pattern.type !== 'steps' || pattern.distance <= 1) continue;
      for (let i = 0; i < pattern.dx.length; i++) {
        let dx = pattern.dx[i]!;
        let dy = pattern.dy[i]!;
        const g = gcd(Math.abs(dx), Math.abs(dy));
        dx /= g;
        dy /= g;
        if (dx < 0 || (dx === 0 && dy < 0)) {
          dx = -dx;
          dy = -dy;
        }
        lineKeys.add(`${dx},${dy}`);
      }
    }
  }
  const slideLines = [...lineKeys].map((key) => key.split(',').map(Number) as [number, number]);

  const errors = issues.filter((i) => i.level === 'error');
  if (errors.length > 0) throw new VariantError(errors);

  return {
    def,
    id: def.id,
    name: def.name,
    version: def.version,
    description: def.description,
    files,
    ranks,
    size,
    cellNames,
    sides,
    side,
    turnOrder,
    teams,
    teamOf,
    enemiesOf,
    pieces,
    setup,
    isWall,
    initialMods,
    turn: def.turn,
    rule,
    triggers,
    initialRoyals,
    royalTypes,
    pieceOrder: Object.keys(def.pieces),
    maxPromoteKeys: Math.max(1, ...[...pieces.values()].map((p) => p.promoteTo.length + 1)),
    attack: [[...attack[0].values()], [...attack[1].values()]],
    slideLines,
    warnings: issues.filter((i) => i.level === 'warning'),
  };
}

const DEFAULT_TURN: VariantDef['turn'] = { movesPerTurn: 1, pass: 'never', samePieceTwice: true };

/**
 * Validates raw variant data, resolves `extends`, fills defaults, and compiles it.
 * `resolve` looks up a base variant by id when the data uses `extends`.
 */
export function compileVariant(
  raw: unknown,
  opts: { resolve?: (id: string) => unknown } = {},
): CompiledVariant {
  const merged = resolveInheritance(raw, opts.resolve);
  const parsed = VariantSchema.safeParse(merged);
  if (!parsed.success) {
    throw new VariantError(
      parsed.error.issues.map((i) => ({
        level: 'error',
        path: formatPath(i.path),
        message: i.message,
      })),
    );
  }
  const data = parsed.data;
  const missing: Issue[] = [];
  for (const key of ['board', 'pieces', 'setup'] as const) {
    if (data[key] === undefined) {
      missing.push(error(key, `Missing "${key}": define it here or extend a variant that has it.`));
    }
  }
  if (missing.length > 0) throw new VariantError(missing);
  const def: VariantDef = {
    ...data,
    board: data.board!,
    pieces: data.pieces!,
    setup: data.setup!,
    turnOrder: data.turnOrder ?? data.sides.map((s) => s.id),
    teams: data.teams ?? data.sides.map((s) => [s.id]),
    turn: data.turn ?? DEFAULT_TURN,
    rules: data.rules ?? [],
    triggers: data.triggers ?? [],
  };
  return finalizeVariant(def);
}
