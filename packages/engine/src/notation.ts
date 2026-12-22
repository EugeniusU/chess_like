/** Notation: a short unique string per move. See SPEC.md 6.8. */
import type { Move } from './types';
import type { Position } from './state';

function symbolOf(pos: Position, type: string): string {
  return pos.v.pieces.get(type)?.symbol ?? '?';
}

export function moveToNotation(pos: Position, move: Move): string {
  const v = pos.v;
  switch (move.kind) {
    case 'move': {
      const capture = move.ep === true || pos.cells[move.to] !== null;
      const base = `${v.cellNames[move.from]}${capture ? 'x' : '-'}${v.cellNames[move.to]}`;
      return move.promotion !== undefined ? `${base}=${symbolOf(pos, move.promotion)}` : base;
    }
    case 'castle': {
      const kingFile = move.from % v.files;
      const rookFile = move.rook % v.files;
      return rookFile > kingFile ? 'O-O' : 'O-O-O';
    }
    case 'drop':
      return `${symbolOf(pos, move.piece)}@${v.cellNames[move.to]}`;
    case 'ability': {
      const from = v.cellNames[move.from];
      const piece = pos.cells[move.from];
      const ability = piece ? v.pieces.get(piece.type)?.abilities.find((a) => a.id === move.ability) : undefined;
      if (ability?.type === 'transform') {
        return `${from}=${symbolOf(pos, move.choice ?? '')}`;
      }
      return `${from}>>${move.to !== undefined ? v.cellNames[move.to] : '?'}`;
    }
    case 'pass':
      return '--';
  }
}
