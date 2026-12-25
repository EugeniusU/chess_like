/**
 * Views: plain data describing what a seat may see. In v1 every seat sees everything; fog of war
 * will censor these objects later without changing their consumers.
 */
import { isAttacked } from './attack';
import { variantCards } from './cards';
import type { Card } from './cards';
import type { CompiledVariant } from './compile';
import type { GameState } from './game';
import { royalCells, type Hands } from './state';
import type { GameEvent, Move, Piece, Result } from './types';

export interface VariantInfo {
  id: string;
  version: string;
  name: string;
  description: string | null;
  files: number;
  ranks: number;
  sides: { id: string; name: string; team: number }[];
  turnOrder: string[];
  pieces: {
    id: string;
    name: string;
    symbol: string;
    value: number;
    royal: boolean;
    abilities: { id: string; name: string; type: string; uses: number; into: string[] }[];
  }[];
  /** Cells with a wall. */
  walls: number[];
  turn: { movesPerTurn: number; pass: string; samePieceTwice: boolean };
  /** Rule presets in plain words, for display. */
  rules: string[];
  /** The variant as rule cards (sentences grouped by topic). */
  cards: Card[];
  usesHands: boolean;
}

export interface PositionInfo {
  cells: (Piece | null)[];
  mods: (string[] | null)[] | null;
  hands: Hands | null;
  sideToMove: string;
  movesLeft: number;
  halfmove: number;
  checks: Record<string, number>;
  lastMove: Move | null;
  ply: number;
}

export interface HistoryEntry {
  ply: number;
  notation: string;
  move: Move;
  side: string;
}

export interface View {
  variant: VariantInfo;
  position: PositionInfo;
  legalMoves: Move[];
  /** Whether the side to move is in check, and which of its royal cells are attacked. */
  inCheck: boolean;
  checkCells: number[];
  result: Result | null;
  history: HistoryEntry[];
  events: GameEvent[];
}

type Rule = CompiledVariant['def']['rules'][number];

function describeRule(rule: Rule): string {
  if (typeof rule === 'string') return rule;
  if ('kingOfTheHill' in rule) {
    const zone = rule.kingOfTheHill;
    if (zone.type === 'rectangle') return `king of the hill (${zone.from}..${zone.to})`;
    if (zone.type === 'lastRanks') return `king of the hill (last ${zone.count} ranks)`;
    return `king of the hill (${zone.cells.join(', ')})`;
  }
  if ('castling' in rule) return `castling (with the ${rule.castling.rook})`;
  if ('fifty-move' in rule) return `fifty-move (${rule['fifty-move'].plies} plies)`;
  if ('reserve-pool' in rule) {
    return rule['reserve-pool'].forbidImmobileDrop ? 'reserve-pool (no immobile drops)' : 'reserve-pool';
  }
  if ('winOnChecks' in rule) return `win on ${rule.winOnChecks} checks`;
  return `stalemate is a ${rule.stalemate}`;
}

export function describeVariant(v: CompiledVariant): VariantInfo {
  return {
    id: v.id,
    version: v.version,
    name: v.name,
    description: v.description ?? null,
    files: v.files,
    ranks: v.ranks,
    sides: v.sides.map((s) => ({ id: s.id, name: s.name, team: s.team })),
    turnOrder: [...v.turnOrder],
    pieces: v.pieceOrder.map((id) => {
      const p = v.pieces.get(id)!;
      return {
        id,
        name: p.name,
        symbol: p.symbol,
        value: p.value,
        royal: p.royal,
        abilities: p.abilities.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          uses: a.uses,
          into: [...a.into],
        })),
      };
    }),
    walls: v.isWall.reduce<number[]>((out, wall, cell) => {
      if (wall) out.push(cell);
      return out;
    }, []),
    turn: {
      movesPerTurn: v.turn.movesPerTurn,
      pass: v.turn.pass,
      samePieceTwice: v.turn.samePieceTwice,
    },
    rules: v.def.rules.map(describeRule),
    cards: variantCards(v.def),
    usesHands: v.rule.reservePool !== null,
  };
}

export function createView(state: GameState, _forSide?: string): View {
  const pos = state.pos;
  const enemies = pos.v.enemiesOf[pos.sideToMove]!;
  const checkCells = royalCells(pos, pos.sideToMove).filter((cell) => isAttacked(pos, cell, enemies));

  const history: HistoryEntry[] = [];
  for (let s: GameState | null = state; s && s.prev; s = s.prev) {
    history.push({ ply: s.ply, notation: s.notation!, move: s.move!, side: s.pos.lastMoveSide! });
  }
  history.reverse();

  return {
    variant: describeVariant(pos.v),
    position: {
      cells: pos.cells,
      mods: pos.mods,
      hands: pos.hands,
      sideToMove: pos.sideToMove,
      movesLeft: pos.movesLeft,
      halfmove: pos.halfmove,
      checks: pos.checks,
      lastMove: pos.lastMove,
      ply: pos.ply,
    },
    legalMoves: state.legal,
    inCheck: checkCells.length > 0,
    checkCells,
    result: state.result,
    history,
    events: state.events,
  };
}
