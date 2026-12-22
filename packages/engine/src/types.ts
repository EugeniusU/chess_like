/** Shared value types: moves, results and events. */

export type Move =
  | { kind: 'move'; from: number; to: number; promotion?: string; ep?: true }
  | { kind: 'castle'; from: number; to: number; rook: number; rookTo: number }
  | { kind: 'drop'; piece: string; to: number }
  | { kind: 'ability'; ability: string; from: number; to?: number; choice?: string }
  | { kind: 'pass' };

export type MoveKind = Move['kind'];

export type ResultReason =
  | 'checkmate'
  | 'stalemate'
  | 'royal-captured'
  | 'checks'
  | 'zone'
  | 'fifty-move'
  | 'repetition';

/** `winner` lists the sides that win; `null` means a draw. `loser` is set when one side lost. */
export interface Result {
  winner: string[] | null;
  reason: ResultReason;
  loser?: string;
}

export type GameEvent =
  | { type: 'move'; from: number; to: number; piece: Piece }
  | { type: 'capture'; cell: number; piece: Piece }
  | { type: 'promote'; cell: number; from: string; to: string }
  | { type: 'castle'; from: number; to: number; rook: number; rookTo: number }
  | { type: 'drop'; cell: number; piece: Piece }
  | { type: 'ability'; ability: string; from: number; to: number | null; choice: string | null }
  | { type: 'removed'; cell: number; piece: Piece }
  | { type: 'trigger'; cell: number; modifier: string }
  | { type: 'modifierRemoved'; cell: number; modifier: string }
  | { type: 'check'; side: string }
  | { type: 'pass' };

/** A piece on the board (or in a view of the board). Plain data, safe to serialize. */
export interface Piece {
  id: number;
  type: string;
  side: string;
  hasMoved: boolean;
  /** The type the piece had before promoting; what returns to a hand when captured. */
  baseType?: string;
  /** Remaining uses per ability id, for pieces that have abilities. */
  uses?: Record<string, number>;
}

export function sameMove(a: Move, b: Move): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'move':
      return b.kind === 'move' && a.from === b.from && a.to === b.to && a.promotion === b.promotion;
    case 'castle':
      return b.kind === 'castle' && a.from === b.from && a.to === b.to;
    case 'drop':
      return b.kind === 'drop' && a.piece === b.piece && a.to === b.to;
    case 'ability':
      return (
        b.kind === 'ability' &&
        a.ability === b.ability &&
        a.from === b.from &&
        a.to === b.to &&
        a.choice === b.choice
      );
    case 'pass':
      return true;
  }
}

/** Short human-readable description, used in error messages and logs. */
export function describeMove(move: Move): string {
  switch (move.kind) {
    case 'move':
      return `${move.from}-${move.to}${move.promotion ? `=${move.promotion}` : ''}${move.ep ? ' ep' : ''}`;
    case 'castle':
      return `castle ${move.from}->${move.to}`;
    case 'drop':
      return `drop ${move.piece}@${move.to}`;
    case 'ability':
      return `${move.ability} ${move.from}${move.to !== undefined ? `->${move.to}` : ''}${move.choice ? `=${move.choice}` : ''}`;
    case 'pass':
      return 'pass';
  }
}
