/**
 * Lookups into a variant description (`view.variant`): pieces, sides and their token colours.
 */
import type { Hands, Piece, VariantInfo } from '@chesslike/engine';

export type PieceInfo = VariantInfo['pieces'][number];
export type SideInfo = VariantInfo['sides'][number];

/** How many token colours the palette has (`.side-0` ... `.side-7` in styles.css). */
export const PALETTE_SIZE = 8;

export interface VariantIndex {
  variant: VariantInfo;
  pieces: Map<string, PieceInfo>;
  /** Side id → its place in `variant.sides`, which picks the token colour. */
  sides: Map<string, { index: number; info: SideInfo }>;
  walls: Set<number>;
}

export function indexVariant(variant: VariantInfo): VariantIndex {
  return {
    variant,
    pieces: new Map(variant.pieces.map((piece) => [piece.id, piece])),
    sides: new Map(variant.sides.map((info, index) => [info.id, { index, info }])),
    walls: new Set(variant.walls),
  };
}

/** The CSS class that carries a side's token colours. Further sides cycle through the palette. */
export function sideClassName(index: number): string {
  return `side-${((index % PALETTE_SIZE) + PALETTE_SIZE) % PALETTE_SIZE}`;
}

export function sideName(index: VariantIndex, sideId: string): string {
  return index.sides.get(sideId)?.info.name ?? sideId;
}

export function pieceName(index: VariantIndex, type: string): string {
  return index.pieces.get(type)?.name ?? type;
}

export function pieceSymbol(index: VariantIndex, type: string): string {
  return index.pieces.get(type)?.symbol ?? '?';
}

/** The display name of a piece's ability, or undefined when the piece or ability is unknown. */
export function abilityName(index: VariantIndex, type: string | undefined, abilityId: string): string | undefined {
  if (type === undefined) return undefined;
  return index.pieces.get(type)?.abilities.find((ability) => ability.id === abilityId)?.name;
}

/** "white knight" — lower case, for cell labels. */
export function describePiece(index: VariantIndex, piece: Piece): string {
  return `${sideName(index, piece.side)} ${pieceName(index, piece.type)}`.toLowerCase();
}

export function handEntries(hands: Hands | null, index: VariantIndex, sideId: string): { type: string; count: number }[] {
  const hand = hands?.[sideId] ?? {};
  const out: { type: string; count: number }[] = [];
  // In variant piece order, so the hand is listed the same way every time.
  for (const piece of index.variant.pieces) {
    const count = hand[piece.id] ?? 0;
    if (count > 0) out.push({ type: piece.id, count });
  }
  return out;
}
