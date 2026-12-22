/**
 * Attack detection by reverse lookup: instead of generating every enemy move, walk from the
 * target cell outwards along each direction an attacker could come from.
 */
import type { Position } from './state';

export function isAttacked(pos: Position, cell: number, bySides: readonly string[]): boolean {
  const v = pos.v;
  const cells = pos.cells;
  const files = v.files;
  const ranks = v.ranks;
  const f0 = cell % files;
  const r0 = (cell / files) | 0;

  for (const bySide of bySides) {
    const info = v.side.get(bySide);
    if (!info) continue;
    const table = v.attack[info.orient];
    for (let d = 0; d < table.length; d++) {
      const dir = table[d]!;
      const entries = dir.entries;
      let f = f0;
      let r = r0;
      let passedWall = false;
      for (let k = 1; k <= dir.maxDist; k++) {
        f -= dir.dx;
        r -= dir.dy;
        if (f < 0 || f >= files || r < 0 || r >= ranks) break;
        const c = r * files + f;
        if (v.isWall[c]) {
          passedWall = true;
          if (k >= dir.maxJump) break;
          continue;
        }
        const p = cells[c] ?? null;
        if (p === null) continue;
        if (p.side === bySide) {
          for (let e = 0; e < entries.length; e++) {
            const entry = entries[e]!;
            if (entry.type !== p.type || k > entry.maxDist) continue;
            if (entry.onlyIfNeverMoved && p.hasMoved) continue;
            if (passedWall && !entry.jumpOver) continue;
            return true;
          }
        }
        break;
      }
    }
  }
  return false;
}
