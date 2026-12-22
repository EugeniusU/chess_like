import type { Piece } from '@chesslike/engine';
import { sideClassName, type VariantIndex } from '../variantInfo';

/** What a piece token shows: a symbol in the colours of its side. */
export interface TokenSpec {
  symbol: string;
  name: string;
  royal: boolean;
  /** The CSS class with the side's colours (see `sideClassName`). */
  sideClass: string;
  /** Remaining uses of the piece's abilities, when it has any. */
  uses?: number;
}

export function tokenSpec(index: VariantIndex, type: string, sideId: string, uses?: number): TokenSpec {
  const info = index.pieces.get(type);
  return {
    symbol: info?.symbol ?? '?',
    name: info?.name ?? type,
    royal: info?.royal ?? false,
    sideClass: sideClassName(index.sides.get(sideId)?.index ?? 0),
    uses,
  };
}

/** A round token with the piece symbol; royal pieces carry a ring, abilities left a number. */
export function Token({ spec }: { spec: TokenSpec }) {
  const uses = spec.uses ?? 0;
  const title = uses > 0 ? `${spec.name} (${uses} ${uses === 1 ? 'use' : 'uses'} left)` : spec.name;
  return (
    <span className={`token ${spec.sideClass}${spec.royal ? ' royal' : ''}`} title={title}>
      {spec.symbol}
      {uses > 0 && <span className="uses">{uses}</span>}
    </span>
  );
}

export function pieceToken(index: VariantIndex, piece: Piece): TokenSpec {
  return tokenSpec(index, piece.type, piece.side, usesLeftOf(piece));
}

function usesLeftOf(piece: Piece): number | undefined {
  const values = Object.values(piece.uses ?? {});
  if (values.length === 0) return undefined;
  return values.reduce((total, left) => total + Math.max(0, left), 0);
}
