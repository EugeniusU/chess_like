/**
 * What the human is doing on the board (selection, drop mode, an open choice), the moves that
 * follow from it, and short texts for moves. Everything here reads views only: moves are picked
 * out of `view.legalMoves` and passed back unchanged.
 */
import type { Move, Piece, PositionInfo, View } from '@chesslike/engine';
import { cellName, fileOf, type Geometry } from './boardGeometry';
import { abilityName, pieceName, pieceSymbol, type VariantIndex } from './variantInfo';

/**
 * The current interaction. It records the view it was made in: any other view (a move, undo, a
 * new game) drops it, so nothing stale survives a board change.
 */
export type Interaction =
  | { kind: 'none' }
  | { kind: 'piece'; view: View; cell: number }
  | { kind: 'hand'; view: View; piece: string }
  | { kind: 'choose'; view: View; from: number; cell: number; moves: Move[] };

export const NO_INTERACTION: Interaction = { kind: 'none' };

/** The interaction as it applies to `view`. */
export function interactionFor(interaction: Interaction, view: View | null): Interaction {
  return interaction.kind !== 'none' && interaction.view === view ? interaction : NO_INTERACTION;
}

/** Moves of one piece: targets on the board, and transforms that have none. */
export interface Candidates {
  /** Target cell → the moves that end there. Several only when there is a choice (promotion). */
  toMoves: Map<number, Move[]>;
  /** Transform abilities: buttons in the ability menu instead of targets. */
  transforms: Move[];
}

export function candidatesFor(legal: readonly Move[], from: number): Candidates {
  const toMoves = new Map<number, Move[]>();
  const transforms: Move[] = [];
  for (const move of legal) {
    if (move.kind === 'drop' || move.kind === 'pass' || move.from !== from) continue;
    if (move.to === undefined) transforms.push(move);
    else toMoves.set(move.to, [...(toMoves.get(move.to) ?? []), move]);
  }
  return { toMoves, transforms };
}

/** Cell → the drop of `piece` there. */
export function dropTargetsFor(legal: readonly Move[], piece: string): Map<number, Move> {
  const out = new Map<number, Move>();
  for (const move of legal) if (move.kind === 'drop' && move.piece === piece) out.set(move.to, move);
  return out;
}

/** How many legal drops each piece type in the hand has. */
export function dropCounts(legal: readonly Move[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const move of legal) {
    if (move.kind !== 'drop') continue;
    out.set(move.piece, (out.get(move.piece) ?? 0) + 1);
  }
  return out;
}

export function passMove(legal: readonly Move[]): Move | null {
  return legal.find((move) => move.kind === 'pass') ?? null;
}

/** A move that takes a piece off `to` (or the pawn taken en passant). */
export function isCapture(position: PositionInfo, move: Move): boolean {
  return move.kind === 'move' && (move.ep === true || (position.cells[move.to] ?? null) !== null);
}

function pieceAt(position: PositionInfo, cell: number): Piece | null {
  return position.cells[cell] ?? null;
}

/** What the board shows for the current interaction. */
export interface BoardSelection {
  /** The selected piece's cell. */
  selected: number | null;
  /** Legal target cells; `true` when a move there captures. */
  targets: Map<number, boolean>;
  /** The piece type picked from the hand, while in drop mode. */
  dropPiece: string | null;
  /** The selected piece's transform abilities. */
  transforms: Move[];
  /** An open choice between several moves to one cell (promotion). */
  chooser: { cell: number; moves: Move[] } | null;
}

export function selectionFor(view: View, interaction: Interaction): BoardSelection {
  const { position, legalMoves } = view;
  switch (interaction.kind) {
    case 'none':
      return { selected: null, targets: new Map(), dropPiece: null, transforms: [], chooser: null };
    case 'piece': {
      const { toMoves, transforms } = candidatesFor(legalMoves, interaction.cell);
      const targets = new Map<number, boolean>();
      for (const [to, moves] of toMoves) targets.set(to, moves.some((move) => isCapture(position, move)));
      return { selected: interaction.cell, targets, dropPiece: null, transforms, chooser: null };
    }
    case 'hand': {
      const targets = new Map<number, boolean>();
      for (const to of dropTargetsFor(legalMoves, interaction.piece).keys()) targets.set(to, false);
      return { selected: null, targets, dropPiece: interaction.piece, transforms: [], chooser: null };
    }
    case 'choose': {
      // While the choice is open the board keeps showing the piece and the cell clicked.
      const captures = interaction.moves.some((move) => isCapture(position, move));
      return {
        selected: interaction.from,
        targets: new Map([[interaction.cell, captures]]),
        dropPiece: null,
        transforms: [],
        chooser: { cell: interaction.cell, moves: interaction.moves },
      };
    }
  }
}

/** The cells a move touches: where it starts and where it ends. */
export interface MoveCells {
  from: number[];
  to: number[];
}

const NO_CELLS: MoveCells = { from: [], to: [] };

/** Used for the last move and for the hint. Castling counts for the royal's from and to. */
export function moveCells(move: Move | null): MoveCells {
  if (move === null) return NO_CELLS;
  switch (move.kind) {
    case 'move':
    case 'castle':
      return { from: [move.from], to: [move.to] };
    case 'drop':
      return { from: [], to: [move.to] };
    case 'ability':
      return { from: [move.from], to: move.to === undefined ? [] : [move.to] };
    case 'pass':
      return NO_CELLS;
  }
}

/** Short label for one move in a menu: "Queen (Q)", "Knight b1-a3", "Change shape into Rook (R)". */
export function optionLabel(index: VariantIndex, g: Geometry, position: PositionInfo, move: Move): string {
  switch (move.kind) {
    case 'move': {
      const piece = pieceAt(position, move.from);
      const name = piece === null ? 'Piece' : pieceName(index, piece.type);
      // A move that promotes is one of several options to the same cell; the piece is the choice.
      if (move.promotion !== undefined) return `${pieceName(index, move.promotion)} (${pieceSymbol(index, move.promotion)})`;
      return `${name} ${cellName(g, move.from)}-${cellName(g, move.to)}`;
    }
    case 'castle':
      return fileOf(g, move.rook) > fileOf(g, move.from) ? 'Castle kingside (O-O)' : 'Castle queenside (O-O-O)';
    case 'ability': {
      const name = abilityName(index, pieceAt(position, move.from)?.type, move.ability) ?? move.ability;
      if (move.choice !== undefined) {
        return `${name} into ${pieceName(index, move.choice)} (${pieceSymbol(index, move.choice)})`;
      }
      return move.to === undefined ? name : `${name} to ${cellName(g, move.to)}`;
    }
    case 'drop':
      return `Drop ${pieceName(index, move.piece)} on ${cellName(g, move.to)}`;
    case 'pass':
      return 'Pass';
  }
}

/** A move in words, for tooltips and for hints that have no arrow. */
export function describeMove(index: VariantIndex, g: Geometry, position: PositionInfo, move: Move): string {
  switch (move.kind) {
    case 'move': {
      const piece = pieceAt(position, move.from);
      const promotion = move.promotion !== undefined ? `, promoting to ${pieceName(index, move.promotion)}` : '';
      return `${piece ? pieceName(index, piece.type) : 'Piece'} ${cellName(g, move.from)} to ${cellName(g, move.to)}${promotion}${
        move.ep ? ' (en passant)' : ''
      }`;
    }
    case 'castle':
      return fileOf(g, move.rook) > fileOf(g, move.from) ? 'Castling kingside (O-O)' : 'Castling queenside (O-O-O)';
    default:
      return optionLabel(index, g, position, move);
  }
}
