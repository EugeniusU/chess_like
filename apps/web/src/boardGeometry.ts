/**
 * Board geometry for the UI: cell indexes, cell names and where a cell sits on screen.
 *
 * Cells are a flat array of `files * ranks`, index = `rank * files + file`, with rank 0 at the
 * bottom (the first side's home side). Views do not carry cell names, so they are computed here.
 * Nothing in this file needs engine code.
 */

export interface Geometry {
  files: number;
  ranks: number;
  /** False: rank 0 at the bottom. True: the board is turned round (ranks and files reversed). */
  flipped: boolean;
}

export function fileOf(g: Geometry, cell: number): number {
  return cell % g.files;
}

export function rankOf(g: Geometry, cell: number): number {
  return Math.floor(cell / g.files);
}

/** The file letter: `a`, `b`, ... */
export function fileLetter(file: number): string {
  return String.fromCharCode(97 + file);
}

/** "e4": file letters from `a`, rank numbers from 1. */
export function cellName(g: Geometry, cell: number): string {
  return `${fileLetter(fileOf(g, cell))}${rankOf(g, cell) + 1}`;
}

/** Every cell in display order: left to right, top to bottom. */
export function displayOrder(g: Geometry): number[] {
  const out: number[] = [];
  for (let row = 0; row < g.ranks; row++) {
    const rank = g.flipped ? row : g.ranks - 1 - row;
    for (let col = 0; col < g.files; col++) {
      const file = g.flipped ? g.files - 1 - col : col;
      out.push(rank * g.files + file);
    }
  }
  return out;
}

/** File letters as displayed along the bottom, left to right. */
export function fileLabels(g: Geometry): string[] {
  return Array.from({ length: g.files }, (_, col) => fileLetter(g.flipped ? g.files - 1 - col : col));
}

/** Rank numbers as displayed along the left, top to bottom. */
export function rankLabels(g: Geometry): string[] {
  return Array.from({ length: g.ranks }, (_, row) => String((g.flipped ? row : g.ranks - 1 - row) + 1));
}

/** Column and row of a cell on screen (0 = leftmost / topmost). */
export function displayPos(g: Geometry, cell: number): { col: number; row: number } {
  const file = fileOf(g, cell);
  const rank = rankOf(g, cell);
  return {
    col: g.flipped ? g.files - 1 - file : file,
    row: g.flipped ? rank : g.ranks - 1 - rank,
  };
}

/** a1 is a dark square, as on a chess board. */
export function isDarkSquare(g: Geometry, cell: number): boolean {
  return (fileOf(g, cell) + rankOf(g, cell)) % 2 === 0;
}

/** Where a popover anchored at a cell opens: towards the side of the board with more room. */
export function popoverPlacement(g: Geometry, cell: number): { vertical: 'down' | 'up'; horizontal: 'start' | 'end' } {
  const { col, row } = displayPos(g, cell);
  return {
    vertical: row * 2 < g.ranks ? 'down' : 'up',
    horizontal: col * 2 < g.files ? 'start' : 'end',
  };
}

/** An arrow drawn in cell units on an SVG with viewBox `0 0 files ranks`. */
export interface Arrow {
  shaft: { x1: number; y1: number; x2: number; y2: number };
  head: string;
}

/** Arrow from the centre of one cell to the centre of another, in display coordinates. */
export function arrowBetween(g: Geometry, from: number, to: number): Arrow | null {
  if (from === to) return null;
  const a = displayPos(g, from);
  const b = displayPos(g, to);
  const x1 = a.col + 0.5;
  const y1 = a.row + 0.5;
  const dx = b.col + 0.5 - x1;
  const dy = b.row + 0.5 - y1;
  const length = Math.hypot(dx, dy);
  const ux = dx / length;
  const uy = dy / length;
  // Leave the source cell's centre free and stop short of the target's centre.
  const start = 0.3;
  const tip = length - Math.min(0.3, length * 0.35);
  const headLength = Math.min(0.42, (tip - start) * 0.7);
  const base = tip - headLength;
  const halfWidth = headLength * 0.5;
  const px = -uy;
  const py = ux;
  const point = (t: number): [number, number] => [x1 + ux * t, y1 + uy * t];
  const [bx, by] = point(base);
  const [tx, ty] = point(tip);
  const [sx, sy] = point(start);
  return {
    shaft: { x1: sx, y1: sy, x2: bx, y2: by },
    head: `${tx},${ty} ${bx + px * halfWidth},${by + py * halfWidth} ${bx - px * halfWidth},${by - py * halfWidth}`,
  };
}
