/**
 * Rule cards: a variant as short sentences grouped by topic, generated from the data. This is
 * how someone who does not know the format reads a variant. Plain data, for the UI and the CLI.
 */
import { compactCells } from './diff';
import type { Ability, MovePattern, PieceDef, Rule, VariantDef, Zone } from './schema';

export type CardSection = 'board' | 'pieces' | 'turns' | 'winning' | 'special';

export interface Card {
  section: CardSection;
  title: string;
  text: string;
}

type Directions = Extract<MovePattern, { type: 'steps' }>['directions'];
type ObjectRule = Extract<Rule, object>;
type Promotion = NonNullable<PieceDef['promote']>;

const ORTHOGONAL = ['forward', 'backward', 'left', 'right'];
const DIAGONAL = ['forwardLeft', 'forwardRight', 'backLeft', 'backRight'];
const ALL_DIRECTIONS = [...ORTHOGONAL, ...DIAGONAL];
const DIRECTION_NAMES: Record<string, string> = {
  forward: 'forward',
  backward: 'backward',
  left: 'left',
  right: 'right',
  forwardLeft: 'forward-left',
  forwardRight: 'forward-right',
  backLeft: 'backward-left',
  backRight: 'backward-right',
};

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

/** "a", "a or b", "a, b or c" */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} or ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const SMALL_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

/** Small numbers as words, as they read in a sentence. */
function numberWord(n: number): string {
  return Number.isInteger(n) && n >= 0 && n < SMALL_NUMBERS.length ? SMALL_NUMBERS[n]! : String(n);
}

/** Where a pattern reaches, in words, relative to the side's forward direction. */
export function directionsPhrase(directions: Directions): string {
  if (directions === 'all') return 'in any direction';
  if (directions === 'orthogonal') return 'orthogonally';
  if (directions === 'diagonal') return 'diagonally';
  if (sameSet(directions, ALL_DIRECTIONS)) return 'in any direction';
  if (sameSet(directions, ORTHOGONAL)) return 'orthogonally';
  if (sameSet(directions, DIAGONAL)) return 'diagonally';
  if (sameSet(directions, ['forward', 'backward'])) return 'forward or backward';
  if (sameSet(directions, ['left', 'right'])) return 'sideways';
  if (sameSet(directions, ['forwardLeft', 'forwardRight'])) return 'diagonally forward';
  if (sameSet(directions, ['backLeft', 'backRight'])) return 'diagonally backward';
  if (sameSet(directions, ['forwardLeft', 'backLeft'])) return 'left, straight or diagonally';
  if (sameSet(directions, ['forwardRight', 'backRight'])) return 'right, straight or diagonally';
  return directions.map((name) => DIRECTION_NAMES[name] ?? name).join(', ');
}

function leapTargets(offsets: [number, number][]): string {
  const pairs = [
    ...new Set(
      offsets.map(([dx, dy]) => {
        const a = Math.abs(dx);
        const b = Math.abs(dy);
        return a <= b ? `${a},${b}` : `${b},${a}`;
      }),
    ),
  ].sort();
  const only = pairs.length === 1 ? pairs[0]! : null;
  if (only === '1,2') return 'like a knight';
  if (only === '0,2') return 'two squares orthogonally, over anything';
  if (only === '2,2') return 'two squares diagonally, over anything';
  if (only === '1,3') return 'like a camel (one square sideways and three forward)';
  return `with offsets ${pairs.map((pair) => `(${pair})`).join(', ')}`;
}

function patternPhrase(pattern: MovePattern): string {
  if (pattern.type === 'anyEmpty') return 'jumps to any empty square';
  if (pattern.type === 'leap') {
    const verb =
      pattern.captures === 'none' ? 'leaps, without capturing,' : pattern.captures === 'only' ? 'captures by leaping' : 'leaps';
    return `${verb} ${leapTargets(pattern.offsets)}`;
  }
  const firstMoveOnly = pattern.onlyIfNeverMoved;
  const howFar =
    pattern.distance === 'slide'
      ? 'any number of squares'
      : firstMoveOnly && pattern.distance === 2
        ? 'two squares'
        : pattern.distance === 1
          ? 'one square'
          : `up to ${pattern.distance} squares`;
  let text = `${pattern.captures === 'only' ? 'captures' : 'moves'} ${howFar} ${directionsPhrase(pattern.directions)}`;
  if (firstMoveOnly) text += ' on its first move';
  if (pattern.captures === 'none') text += ' without capturing';
  if (pattern.jumpOver.includes('wall')) text += ', jumping over walls';
  return text;
}

function zonePhrase(zone: Zone): string {
  if (zone.type === 'lastRanks') return zone.count === 1 ? 'on the last rank' : `on the last ${numberWord(zone.count)} ranks`;
  if (zone.type === 'rectangle') return `on ${zone.from}..${zone.to}`;
  return zone.cells.length <= 4 ? `on ${zone.cells.join(', ')}` : `on ${zone.cells.length} given squares`;
}

const usesPhrase = (uses: number) => (uses === 1 ? 'once per game' : uses === 2 ? 'twice per game' : `${numberWord(uses)} times per game`);

function pieceNames(def: VariantDef, ids: readonly string[]): string[] {
  return ids.map((id) => def.pieces[id]?.name ?? id);
}

function abilityPhrase(ability: Ability, def: VariantDef): string {
  if (ability.type === 'transform') {
    return `may ${ability.name ?? 'transform'}: instead of moving, become a ${list(pieceNames(def, ability.into))} (${usesPhrase(ability.uses)})`;
  }
  return `may ${ability.name ?? 'teleport'}: instead of moving, jump to any empty square (${usesPhrase(ability.uses)})`;
}

function promotionPhrase(promote: Promotion, def: VariantDef): string {
  return `${promote.optional ? 'may become' : 'becomes'} a ${list(pieceNames(def, promote.to))} ${zonePhrase(promote.zone)}`;
}

function pieceCard(id: string, piece: PieceDef, def: VariantDef): Card {
  const parts: string[] = [];
  if (piece.move.length > 0) parts.push(...piece.move.map(patternPhrase));
  if (piece.promote) parts.push(promotionPhrase(piece.promote, def));
  for (const ability of piece.abilities) parts.push(abilityPhrase(ability, def));
  if (piece.royal) parts.push('is royal: the game is lost without it');
  else parts.push(`worth ${piece.value}`);
  return {
    section: 'pieces',
    title: `${piece.name ?? id} (${piece.symbol ?? id.charAt(0).toUpperCase()})`,
    text: `${parts.map(capitalize).join('. ')}.`,
  };
}

function objectRule<K extends string>(rules: readonly Rule[], key: K): Record<K, unknown> | undefined {
  for (const rule of rules) {
    if (typeof rule !== 'string' && key in rule) return rule as Record<K, unknown>;
  }
  return undefined;
}

function hasRule(rules: readonly Rule[], name: string): boolean {
  return rules.some((rule) => rule === name || (typeof rule !== 'string' && name in rule));
}

function sideName(def: VariantDef, id: string): string {
  return def.sides.find((side) => side.id === id)?.name ?? id;
}

function boardCard(def: VariantDef): Card {
  const sentences = [`${def.board.files}×${def.board.ranks} board`];
  for (const [name, cells] of Object.entries(def.board.modifiers)) {
    if (cells.length > 0) sentences.push(`${name === 'wall' ? 'Walls' : `${capitalize(name)} cells`} on ${compactCells(cells).join(', ')}`);
  }
  return { section: 'board', title: 'Board', text: `${capitalize(sentences.join('. '))}.` };
}

function turnsCard(def: VariantDef): Card {
  const order = def.turnOrder.map((id) => sideName(def, id));
  const sentences = [
    order.length === 2 ? `${order[0]} moves first, then ${order[1]}` : `${list(order)} move in this order`,
  ];
  let moves = def.turn.movesPerTurn === 1 ? 'one move per turn' : `${numberWord(def.turn.movesPerTurn)} moves per turn`;
  if (!def.turn.samePieceTwice) moves += ', never with the same piece twice';
  sentences.push(moves);
  if (def.turn.pass === 'always') {
    sentences.push(`a side may skip a move instead of playing${hasRule(def.rules, 'royal-safety') ? ' (not while in check)' : ''}`);
  } else if (def.turn.pass === 'whenStuck') {
    sentences.push('a side with no other legal move may pass');
  }
  return { section: 'turns', title: 'Turns', text: `${sentences.map(capitalize).join('. ')}.` };
}

function winningCards(def: VariantDef): Card[] {
  const wins: string[] = [];
  if (hasRule(def.rules, 'royal-safety')) wins.push('by checkmate');
  const checks = objectRule(def.rules, 'winOnChecks');
  if (checks) wins.push(`after giving check ${numberWord(Number(checks.winOnChecks))} times`);
  const hill = objectRule(def.rules, 'kingOfTheHill')?.kingOfTheHill as Zone | undefined;
  if (hill) {
    const royal = Object.values(def.pieces).find((piece) => piece.royal)?.name?.toLowerCase() ?? 'royal piece';
    wins.push(`by ending your turn with the ${royal} ${zonePhrase(hill)}`);
  }

  const endings: string[] = [];
  const stalemate = objectRule(def.rules, 'stalemate')?.stalemate;
  endings.push(`stalemate (no legal move and not in check) is ${stalemate === 'loss' ? 'a loss' : 'a draw'}`);
  if (hasRule(def.rules, 'threefold-repetition')) endings.push('the same position three times is a draw');
  const plies = (objectRule(def.rules, 'fifty-move')?.['fifty-move'] as { plies: number } | undefined)?.plies ?? 100;
  if (hasRule(def.rules, 'fifty-move')) endings.push(`${plies} plies without a capture or a pawn move is a draw`);
  if (def.turn.movesPerTurn > 1) endings.push('a side that cannot use its remaining moves forfeits them');

  return [
    {
      section: 'winning',
      title: 'Winning',
      text:
        wins.length > 0
          ? `A side wins ${list(wins)}.`
          : 'No rule gives a win; games end when a side has no legal move, by repetition or at the move limit.',
    },
    { section: 'winning', title: 'Draws and other endings', text: `${capitalize(endings.join('; '))}.` },
  ];
}

function specialCards(def: VariantDef): Card[] {
  const cards: Card[] = [];
  if (hasRule(def.rules, 'castling')) {
    const rookType = (objectRule(def.rules, 'castling')?.castling as { rook: string } | undefined)?.rook ?? 'rook';
    const rook = def.pieces[rookType]?.name?.toLowerCase() ?? rookType;
    cards.push({
      section: 'special',
      title: 'Castling',
      text: `The royal may castle once with each ${rook} that has never moved, on the royal's rank.`,
    });
  }
  if (hasRule(def.rules, 'en-passant')) {
    cards.push({
      section: 'special',
      title: 'En passant',
      text: 'A piece that just made a double step may be captured as if it had moved one step.',
    });
  }
  if (hasRule(def.rules, 'reserve-pool')) {
    const pool = (objectRule(def.rules, 'reserve-pool')?.['reserve-pool'] as { forbidImmobileDrop: boolean } | undefined)
      ?.forbidImmobileDrop;
    cards.push({
      section: 'special',
      title: 'Pool',
      text: `Captured pieces go to the capturing side's pool. Instead of moving, a side may drop one on any empty square${
        pool ? ', but not where the piece would have no move' : ''
      }.`,
    });
  }
  if (hasRule(def.rules, 'mines')) {
    cards.push({
      section: 'special',
      title: 'Mines',
      text: 'A piece that arrives on a mine is destroyed, and the mine is spent.',
    });
  }
  for (const trigger of def.triggers) {
    if (hasRule(def.rules, 'mines') && trigger.if.cellHas === 'mine') continue;
    const effects = trigger.do
      .map((effect) => (effect === 'removePiece' ? 'the piece is destroyed' : `the ${effect.removeModifier} is removed`))
      .join(' and ');
    cards.push({
      section: 'special',
      title: capitalize(trigger.if.cellHas),
      text: `When a piece enters a cell with a ${trigger.if.cellHas}: ${effects}.`,
    });
  }
  const teams = def.teams.filter((team) => team.length > 1);
  if (teams.length > 0) {
    const text = teams.map((team) => list(team.map((id) => sideName(def, id)))).join('; ');
    cards.push({ section: 'special', title: 'Teams', text: `${text} play together.` });
  }
  return cards;
}

/** The variant as rule cards: board, pieces, turns, winning and special rules. */
export function variantCards(def: VariantDef): Card[] {
  return [
    boardCard(def),
    ...Object.entries(def.pieces).map(([id, piece]) => pieceCard(id, piece, def)),
    turnsCard(def),
    ...winningCards(def),
    ...specialCards(def),
  ];
}
