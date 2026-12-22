/** Applying a move: pure, returns a new position plus the events that happened. */
import { isAttacked } from './attack';
import { isEnemy, makePiece, royalCells, type Hands, type Position } from './state';
import type { GameEvent, Move, Piece } from './types';

export interface Applied {
  pos: Position;
  events: GameEvent[];
}

export function applyMove(pos: Position, move: Move): Applied {
  const v = pos.v;
  const side = pos.sideToMove;
  const sideInfo = v.side.get(side)!;
  const cells = pos.cells.slice();
  const events: GameEvent[] = [];
  let hands = pos.hands;
  let mods = pos.mods;
  let nextId = pos.nextId;
  let irreversible = false;
  let resetHalfmove = false;
  let movedIds: number[] = [];
  /** Cell a piece arrived at; enterCell triggers look here. */
  let dest: number | null = null;
  let epTarget: number | null = null;

  const capture = (cell: number) => {
    const victim = cells[cell] ?? null;
    if (victim === null) return;
    cells[cell] = null;
    events.push({ type: 'capture', cell, piece: victim });
    resetHalfmove = true;
    irreversible = true;
    if (hands) {
      const type = victim.baseType ?? victim.type;
      const hand = { ...hands[side] };
      hand[type] = (hand[type] ?? 0) + 1;
      hands = { ...hands, [side]: hand };
    }
  };

  switch (move.kind) {
    case 'move': {
      const piece = cells[move.from]!;
      const cp = v.pieces.get(piece.type);
      cells[move.from] = null;
      if (move.ep === true) capture(move.to - sideInfo.forward * v.files);
      else capture(move.to);
      let moved: Piece = piece.hasMoved ? piece : { ...piece, hasMoved: true };
      if (move.promotion !== undefined) {
        moved = makePiece(v, piece.id, move.promotion, side, true);
        moved.baseType = piece.baseType ?? piece.type;
        events.push({ type: 'promote', cell: move.to, from: piece.type, to: move.promotion });
        resetHalfmove = true;
      }
      cells[move.to] = moved;
      events.push({ type: 'move', from: move.from, to: move.to, piece });
      if (cp?.promoteZone) resetHalfmove = true;
      if (
        v.rule.enPassant &&
        cp?.hasDoubleStep &&
        move.to - move.from === 2 * sideInfo.forward * v.files
      ) {
        epTarget = move.from + sideInfo.forward * v.files;
      }
      movedIds = [piece.id];
      dest = move.to;
      break;
    }
    case 'castle': {
      const king = cells[move.from]!;
      const rook = cells[move.rook]!;
      cells[move.from] = null;
      cells[move.rook] = null;
      cells[move.to] = { ...king, hasMoved: true };
      cells[move.rookTo] = { ...rook, hasMoved: true };
      events.push({
        type: 'castle',
        from: move.from,
        to: move.to,
        rook: move.rook,
        rookTo: move.rookTo,
      });
      movedIds = [king.id, rook.id];
      dest = move.to;
      break;
    }
    case 'drop': {
      const piece = makePiece(v, nextId++, move.piece, side, true);
      cells[move.to] = piece;
      const source = hands as Hands;
      const hand = { ...source[side] };
      const left = (hand[move.piece] ?? 1) - 1;
      if (left > 0) hand[move.piece] = left;
      else delete hand[move.piece];
      hands = { ...source, [side]: hand };
      events.push({ type: 'drop', cell: move.to, piece });
      resetHalfmove = true;
      irreversible = true;
      movedIds = [piece.id];
      dest = move.to;
      break;
    }
    case 'ability': {
      const piece = cells[move.from]!;
      const ability = v.pieces
        .get(piece.type)!
        .abilities.find((a) => a.id === move.ability)!;
      const uses = { ...piece.uses, [ability.id]: (piece.uses?.[ability.id] ?? ability.uses) - 1 };
      if (ability.type === 'transform') {
        const type = move.choice!;
        for (const a of v.pieces.get(type)!.abilities) {
          if (uses[a.id] === undefined) uses[a.id] = a.uses;
        }
        cells[move.from] = { ...piece, type, uses, hasMoved: true };
        events.push({ type: 'ability', ability: ability.id, from: move.from, to: null, choice: type });
      } else {
        const to = move.to!;
        cells[move.from] = null;
        cells[to] = { ...piece, uses, hasMoved: true };
        events.push({ type: 'ability', ability: ability.id, from: move.from, to, choice: null });
        dest = to;
      }
      resetHalfmove = true;
      irreversible = true;
      movedIds = [piece.id];
      break;
    }
    case 'pass':
      events.push({ type: 'pass' });
      break;
  }

  // enterCell triggers (never chain in v1)
  if (dest !== null && v.triggers.length > 0) {
    for (const trigger of v.triggers) {
      const present = mods?.[dest];
      if (!present || !present.includes(trigger.if.cellHas)) continue;
      events.push({ type: 'trigger', cell: dest, modifier: trigger.if.cellHas });
      for (const effect of trigger.do) {
        if (effect === 'removePiece') {
          const removed = cells[dest] ?? null;
          if (removed === null) continue;
          cells[dest] = null;
          events.push({ type: 'removed', cell: dest, piece: removed });
          resetHalfmove = true;
          irreversible = true;
        } else {
          if (mods === null) break;
          mods = mods.slice();
          const rest = present.filter((name) => name !== effect.removeModifier);
          mods[dest] = rest.length > 0 ? rest : null;
          events.push({ type: 'modifierRemoved', cell: dest, modifier: effect.removeModifier });
        }
      }
    }
  }

  // Turn bookkeeping
  let movesLeft = pos.movesLeft - 1;
  let turnPos = pos.turnPos;
  let movedThisTurn = pos.movedThisTurn;
  const turnEnds = movesLeft <= 0;
  if (turnEnds) {
    turnPos = (turnPos + 1) % v.turnOrder.length;
    movesLeft = v.turn.movesPerTurn;
    movedThisTurn = [];
  } else if (movedIds.length > 0) {
    movedThisTurn = [...movedThisTurn, ...movedIds];
  }
  const sideToMove = v.turnOrder[turnPos]!;

  // Checks are counted only when a turn ends
  let checks = pos.checks;
  if (turnEnds && v.rule.winOnChecks !== null) {
    const after = { ...pos, cells };
    const gaveCheck = v.enemiesOf[side]!.some((enemy) =>
      royalCells(after, enemy).some((cell) => isAttacked(after, cell, [side])),
    );
    if (gaveCheck) {
      checks = { ...pos.checks, [side]: (pos.checks[side] ?? 0) + 1 };
      events.push({ type: 'check', side });
    }
  }

  return {
    pos: {
      v,
      cells,
      mods,
      hands,
      sideToMove,
      turnPos,
      movesLeft,
      movedThisTurn,
      ep: epTarget,
      halfmove: resetHalfmove ? 0 : pos.halfmove + 1,
      checks,
      lastMove: move,
      lastMoveSide: side,
      irreversiblePly: irreversible ? pos.ply + 1 : pos.irreversiblePly,
      ply: pos.ply + 1,
      nextId,
    },
    events,
  };
}

/** True when the piece at `from` has at least one target (used for drops of pieces that could not move). */
export function hasAnyTarget(pos: Position, type: string, side: string, from: number): boolean {
  const v = pos.v;
  const cp = v.pieces.get(type);
  if (!cp) return false;
  const patterns = cp.patterns[v.side.get(side)!.orient];
  const files = v.files;
  const f0 = from % files;
  const r0 = (from / files) | 0;
  for (const pat of patterns) {
    if (pat.type === 'anyEmpty') return true;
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
        const target = pos.cells[to] ?? null;
        if (target === null) {
          if (pat.canMove) return true;
          continue;
        }
        if (pat.canCapture && isEnemy(v, side, target.side)) return true;
        break;
      }
    }
  }
  return false;
}
