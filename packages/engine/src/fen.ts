/**
 * FEN for variants with exactly two sides whose piece symbols are unique: the first side is
 * written in capitals, the second in lower case. Used by tests and for sharing positions.
 */
import { parseCell } from './cells';
import type { CompiledVariant } from './compile';
import { makePiece, royalCells, type Position } from './state';

function twoSides(v: CompiledVariant) {
  if (v.sides.length !== 2) throw new Error('FEN needs exactly two sides.');
  return [v.sides[0]!, v.sides[1]!] as const;
}

function castlingRights(pos: Position): string {
  const v = pos.v;
  if (!v.rule.castling) return '-';
  let rights = '';
  v.sides.forEach((side, index) => {
    const king = royalCells(pos, side.id).find((cell) => pos.cells[cell]?.hasMoved === false);
    if (king === undefined) return;
    const rank = Math.floor(king / v.files);
    const kingFile = king % v.files;
    let kingside = false;
    let queenside = false;
    pos.cells.forEach((piece, cell) => {
      if (!piece || piece.side !== side.id || piece.type !== v.rule.castling!.rook || piece.hasMoved) return;
      if (Math.floor(cell / v.files) !== rank || Math.abs((cell % v.files) - kingFile) < 3) return;
      if (cell % v.files > kingFile) kingside = true;
      else queenside = true;
    });
    const letter = (k: string, q: string) => `${kingside ? k : ''}${queenside ? q : ''}`;
    rights += index === 0 ? letter('K', 'Q') : letter('k', 'q');
  });
  return rights === '' ? '-' : rights;
}

export function toFen(pos: Position): string {
  const v = pos.v;
  const [first, second] = twoSides(v);
  const rows: string[] = [];
  for (let rank = v.ranks - 1; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < v.files; file++) {
      const piece = pos.cells[rank * v.files + file] ?? null;
      if (piece === null) {
        empty++;
        continue;
      }
      if (empty > 0) {
        row += String(empty);
        empty = 0;
      }
      const symbol = v.pieces.get(piece.type)?.symbol ?? '?';
      row += piece.side === first.id ? symbol : symbol.toLowerCase();
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  const side = pos.sideToMove === first.id ? 'w' : 'b';
  const ep = pos.ep !== null ? v.cellNames[pos.ep] : '-';
  const fullmove = Math.floor(pos.ply / 2) + 1;
  return `${rows.join('/')} ${side} ${castlingRights(pos)} ${ep} ${pos.halfmove} ${fullmove}`;
}

export function parseFen(v: CompiledVariant, fen: string): Position {
  const [first, second] = twoSides(v);
  const [board = '', turn = 'w', castling = '-', epField = '-', halfmoveField = '0', fullmoveField = '1'] =
    fen.trim().split(/\s+/);

  const letterToPiece = new Map<string, { type: string; side: string }>();
  for (const piece of v.pieces.values()) {
    letterToPiece.set(piece.symbol, { type: piece.id, side: first.id });
    letterToPiece.set(piece.symbol.toLowerCase(), { type: piece.id, side: second.id });
  }

  const rows = board.split('/');
  if (rows.length !== v.ranks) {
    throw new Error(`FEN has ${rows.length} ranks; the board has ${v.ranks}.`);
  }
  // FEN has no "moved" flag. A piece counts as never moved only where the variant's setup
  // places that piece type for that side; castling rights refine this for kings and rooks below.
  const home = new Set(v.setup.map((s) => `${s.side}:${s.type}:${s.cell}`));
  const cells: Position['cells'] = new Array(v.size).fill(null);
  let nextId = 0;
  rows.forEach((row, i) => {
    const rank = v.ranks - 1 - i;
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const found = letterToPiece.get(ch);
      if (!found) throw new Error(`Unknown piece letter "${ch}" in FEN.`);
      if (file >= v.files) throw new Error(`Too many cells in FEN rank "${row}".`);
      const cell = rank * v.files + file;
      cells[cell] = makePiece(v, nextId++, found.type, found.side, !home.has(`${found.side}:${found.type}:${cell}`));
      file++;
    }
    if (file !== v.files) throw new Error(`FEN rank "${row}" has ${file} cells; expected ${v.files}.`);
  });

  const sideToMove = turn === 'w' ? first.id : turn === 'b' ? second.id : null;
  if (sideToMove === null) throw new Error(`Unknown side to move "${turn}".`);
  const turnPos = v.turnOrder.indexOf(sideToMove);
  if (turnPos < 0) throw new Error(`Side "${sideToMove}" is not in the turn order.`);

  // Castling rights decide which kings and rooks count as never moved.
  if (v.rule.castling) {
    const perSide = [
      { side: first, king: 'K', queen: 'Q' },
      { side: second, king: 'k', queen: 'q' },
    ] as const;
    for (const { side, king, queen } of perSide) {
      const kingIndex = cells.findIndex(
        (piece) => piece !== null && piece.side === side.id && v.royalTypes.has(piece.type),
      );
      if (kingIndex < 0) continue;
      const rank = Math.floor(kingIndex / v.files);
      const kingFile = kingIndex % v.files;
      const rooks: number[] = [];
      cells.forEach((piece, cell) => {
        if (piece === null || piece.side !== side.id || piece.type !== v.rule.castling!.rook) return;
        if (Math.floor(cell / v.files) === rank) rooks.push(cell);
      });
      const eligible = (cell: number) => Math.abs((cell % v.files) - kingFile) >= 3;
      const kingside = rooks.filter((c) => eligible(c) && c % v.files > kingFile).sort((a, b) => a - b)[0];
      const queenside = rooks.filter((c) => eligible(c) && c % v.files < kingFile).sort((a, b) => b - a)[0];
      const hasKing = castling.includes(king);
      const hasQueen = castling.includes(queen);
      cells[kingIndex] = { ...cells[kingIndex]!, hasMoved: !hasKing && !hasQueen };
      for (const cell of rooks) {
        const keep = (hasKing && cell === kingside) || (hasQueen && cell === queenside);
        cells[cell] = { ...cells[cell]!, hasMoved: !keep };
      }
    }
  }

  const epParsed = epField === '-' ? null : parseCell(epField);
  const ep = epParsed === null ? null : epParsed.rank * v.files + epParsed.file;
  const halfmove = Number(halfmoveField) || 0;
  const fullmove = Number(fullmoveField) || 1;

  return {
    v,
    cells,
    mods: v.initialMods ? v.initialMods.map((m) => (m ? [...m] : null)) : null,
    hands: v.rule.reservePool ? Object.fromEntries(v.sides.map((s) => [s.id, {}])) : null,
    sideToMove,
    turnPos,
    movesLeft: v.turn.movesPerTurn,
    movedThisTurn: [],
    ep,
    halfmove,
    checks: Object.fromEntries(v.sides.map((s) => [s.id, 0])),
    lastMove: null,
    lastMoveSide: null,
    irreversiblePly: 0,
    ply: (fullmove - 1) * 2 + (sideToMove === second.id ? 1 : 0),
    nextId,
  };
}
