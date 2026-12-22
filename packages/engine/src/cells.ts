/** Cells, cell names and cell ranges. A cell is "e4"; a range is the inclusive rectangle "a2..h3". */

export const FILE_LETTERS = 'abcdefghijklmnopqrstuvwxyz';

export function parseCell(name: string): { file: number; rank: number } | null {
  const match = /^([a-z])([1-9]\d*)$/.exec(name);
  if (!match) return null;
  const file = FILE_LETTERS.indexOf(match[1]!);
  const rank = Number(match[2]) - 1;
  if (file < 0 || !Number.isSafeInteger(rank)) return null;
  return { file, rank };
}

export function cellName(file: number, rank: number): string {
  return FILE_LETTERS[file]! + String(rank + 1);
}

/** "e4" → ["e4"]; "a2..h3" → every cell of the rectangle, rank by rank from the bottom. */
export function expandCellRange(spec: string): string[] {
  const [fromSpec, toSpec] = spec.split('..');
  const from = fromSpec ? parseCell(fromSpec) : null;
  const to = toSpec ? parseCell(toSpec) : from;
  if (!from || !to) return [];
  const out: string[] = [];
  const [f0, f1] = from.file <= to.file ? [from.file, to.file] : [to.file, from.file];
  const [r0, r1] = from.rank <= to.rank ? [from.rank, to.rank] : [to.rank, from.rank];
  for (let rank = r0; rank <= r1; rank++) {
    for (let file = f0; file <= f1; file++) out.push(cellName(file, rank));
  }
  return out;
}
