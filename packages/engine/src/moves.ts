/** Move generation: pseudo-legal moves, then the royal-safety filter. */
import { applyMove, hasAnyTarget } from './apply';
import { isAttacked } from './attack';
import type { CompiledPiece } from './compile';
import { isEnemy, royalCells, type Position } from './state';
import type { Move, Piece } from './types';

/**
 * De-duplicates a piece's targets across its patterns (a double step also passes its first
 * cell). A stamp buffer avoids allocating a set per piece.
 */
interface Seen {
  buf: Int32Array;
  width: number;
}

const seen: Seen = { buf: new Int32Array(0), width: 1 };
let stamp = 1;

function beginPiece(pos: Position): number {
  const width = pos.v.maxPromoteKeys;
  const needed = pos.v.size * width;
  if (seen.buf.length < needed) {
    seen.buf = new Int32Array(needed);
    seen.width = width;
    stamp = 1;
  }
  seen.width = width;
  if (stamp === 0x7fffffff) {
    seen.buf.fill(0);
    stamp = 1;
  }
  return stamp++;
}

function addPieceMove(
  out: Move[],
  mark: number,
  pos: Position,
  cp: CompiledPiece,
  piece: Piece,
  from: number,
  to: number,
): void {
  const buf = seen.buf;
  const keyBase = to * seen.width;
  if (
    cp.promoteZone !== null &&
    piece.baseType === undefined &&
    cp.promoteZone(to, pos.v.side.get(piece.side)!)
  ) {
    if (cp.promoteOptional && buf[keyBase] !== mark) {
      buf[keyBase] = mark;
      out.push({ kind: 'move', from, to });
    }
    for (let i = 0; i < cp.promoteTo.length; i++) {
      const key = keyBase + i + 1;
      if (buf[key] === mark) continue;
      buf[key] = mark;
      out.push({ kind: 'move', from, to, promotion: cp.promoteTo[i] });
    }
    return;
  }
  if (buf[keyBase] !== mark) {
    buf[keyBase] = mark;
    out.push({ kind: 'move', from, to });
  }
}

function addCastling(pos: Position, out: Move[], from: number, king: Piece): void {
  const v = pos.v;
  const files = v.files;
  const rule = v.rule.castling!;
  const enemies = v.enemiesOf[king.side]!;
  const row = from - (from % files);
  const kingFile = from % files;
  if (isAttacked(pos, from, enemies)) return;
  for (let file = 0; file < files; file++) {
    const rook = pos.cells[row + file] ?? null;
    if (rook === null || rook.side !== king.side || rook.type !== rule.rook || rook.hasMoved) continue;
    const distance = file - kingFile;
    if (Math.abs(distance) < 3) continue;
    const step = Math.sign(distance);
    let clear = true;
    for (let x = kingFile + step; x !== file; x += step) {
      if (pos.cells[row + x]) {
        clear = false;
        break;
      }
    }
    if (!clear) continue;
    const through = row + kingFile + step;
    const to = row + kingFile + 2 * step;
    if (v.isWall[through] || v.isWall[to]) continue;
    if (isAttacked(pos, through, enemies) || isAttacked(pos, to, enemies)) continue;
    out.push({ kind: 'castle', from, to, rook: row + file, rookTo: through });
  }
}

/** Every move the rules allow before checking the mover's own royal safety. */
export function pseudoMoves(pos: Position): Move[] {
  const v = pos.v;
  const cells = pos.cells;
  const files = v.files;
  const side = pos.sideToMove;
  const orient = v.side.get(side)!.orient;
  const out: Move[] = [];
  const blockRepeat = !v.turn.samePieceTwice && pos.movedThisTurn.length > 0;

  for (let from = 0; from < cells.length; from++) {
    const piece = cells[from] ?? null;
    if (piece === null || piece.side !== side) continue;
    if (blockRepeat && pos.movedThisTurn.includes(piece.id)) continue;
    const cp = v.pieces.get(piece.type);
    if (!cp) continue;
    const mark = beginPiece(pos);

    for (const pat of cp.patterns[orient]) {
      if (pat.onlyIfNeverMoved && piece.hasMoved) continue;
      if (pat.type === 'anyEmpty') {
        for (let to = 0; to < cells.length; to++) {
          if (cells[to] === null && !v.isWall[to]) addPieceMove(out, mark, pos, cp, piece, from, to);
        }
        continue;
      }
      const f0 = from % files;
      const r0 = (from / files) | 0;
      for (let i = 0; i < pat.dx.length; i++) {
        const dx = pat.dx[i]!;
        const dy = pat.dy[i]!;
        let f = f0;
        let r = r0;
        for (let k = 1; k <= pat.distance; k++) {
          f += dx;
          r += dy;
          if (f < 0 || f >= v.files || r < 0 || r >= v.ranks) break;
          const to = r * files + f;
          if (v.isWall[to]) {
            if (!pat.jumpOver) break;
            continue;
          }
          const target = cells[to] ?? null;
          if (target === null) {
            if (k === 1 && v.rule.enPassant && pos.ep === to && pat.canCapture && !pat.canMove) {
              out.push({ kind: 'move', from, to, ep: true });
            }
            if (pat.canMove) addPieceMove(out, mark, pos, cp, piece, from, to);
            continue;
          }
          if (pat.canCapture && isEnemy(v, side, target.side)) {
            addPieceMove(out, mark, pos, cp, piece, from, to);
          }
          break;
        }
      }
    }

    if (v.rule.castling !== null && cp.royal && !piece.hasMoved) {
      addCastling(pos, out, from, piece);
    }

    for (const ability of cp.abilities) {
      const left = piece.uses?.[ability.id] ?? ability.uses;
      if (left <= 0) continue;
      if (ability.type === 'transform') {
        for (const choice of ability.into) out.push({ kind: 'ability', ability: ability.id, from, choice });
      } else {
        for (let to = 0; to < cells.length; to++) {
          if (cells[to] === null && !v.isWall[to]) out.push({ kind: 'ability', ability: ability.id, from, to });
        }
      }
    }
  }

  if (pos.hands) {
    const hand = pos.hands[side]!;
    for (const type in hand) {
      if (!hand[type]) continue;
      for (let to = 0; to < cells.length; to++) {
        if (cells[to] !== null || v.isWall[to]) continue;
        if (v.rule.reservePool?.forbidImmobileDrop && !hasAnyTarget(pos, type, side, to)) continue;
        out.push({ kind: 'drop', piece: type, to });
      }
    }
  }

  if (v.turn.pass === 'always') out.push({ kind: 'pass' });
  return out;
}

/** Could this move leave the mover's own royal attacked or remove it? Cheap pre-check. */
function mayExposeRoyal(pos: Position, move: Move, royals: number[]): boolean {
  const v = pos.v;
  if (v.triggers.length > 0) return true;
  switch (move.kind) {
    case 'pass':
    case 'drop':
      return false;
    case 'castle':
      return true;
    case 'move':
    case 'ability': {
      if (royals.includes(move.from)) return true;
      if (move.kind === 'move' && move.ep === true) return true;
      const files = v.files;
      const ff = move.from % files;
      const fr = (move.from / files) | 0;
      for (const royal of royals) {
        const df = ff - (royal % files);
        const dr = fr - ((royal / files) | 0);
        for (const [lx, ly] of v.slideLines) {
          if (df * ly === dr * lx) return true;
        }
      }
      return false;
    }
  }
}

export function royalsSafe(pos: Position, side: string): boolean {
  const royals = royalCells(pos, side);
  if (royals.length === 0) return false;
  const enemies = pos.v.enemiesOf[side]!;
  for (const cell of royals) {
    if (isAttacked(pos, cell, enemies)) return false;
  }
  return true;
}

export function isInCheck(pos: Position, side: string): boolean {
  const enemies = pos.v.enemiesOf[side]!;
  return royalCells(pos, side).some((cell) => isAttacked(pos, cell, enemies));
}

/** All legal moves for the side to move. Empty when the game is over for that side. */
export function legalMoves(pos: Position): Move[] {
  const pseudo = pseudoMoves(pos);
  const v = pos.v;
  const side = pos.sideToMove;
  const inCheck = isInCheck(pos, side);
  const protectedByRoyal = v.rule.royalSafety && v.initialRoyals[side] !== 0;
  const royals = protectedByRoyal ? royalCells(pos, side) : [];
  const filtered = !protectedByRoyal || royals.length === 0;
  const out: Move[] = [];
  for (const move of pseudo) {
    if (filtered || (!inCheck && !mayExposeRoyal(pos, move, royals))) {
      out.push(move);
      continue;
    }
    if (royalsSafe(applyMove(pos, move).pos, side)) out.push(move);
  }
  // A side with no legal move may pass only when it is not in check (that would be checkmate):
  // either because the variant allows a pass when stuck, or because it cannot use the rest of a
  // turn with several moves (it forfeits them; stalemate applies only at the start of a turn).
  const forfeitsRest = pos.movesLeft < v.turn.movesPerTurn;
  if ((v.turn.pass === 'whenStuck' || forfeitsRest) && out.length === 0 && !inCheck) {
    out.push({ kind: 'pass' });
  }
  return out;
}
