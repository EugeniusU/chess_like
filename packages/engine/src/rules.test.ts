import { describe, expect, it } from 'vitest';
import { createGame, createView, history, isInCheck, loadGame, playMove, saveGame, toFen, undo } from './index';
import { chess, derive, fen, idx, legal, notations, play } from './testing';

describe('castling', () => {
  it('is available for both sides and gone once king or rook has moved', () => {
    const v = chess();
    const g = createGame(v, { fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1' });
    expect(notations(g)).toEqual(expect.arrayContaining(['O-O', 'O-O-O']));
    const after = playMove(g, 'O-O-O');
    expect(after.pos.cells[idx(v, 'c1')]?.type).toBe('king');
    expect(after.pos.cells[idx(v, 'd1')]?.type).toBe('rook');
    expect(after.pos.cells[idx(v, 'a1')]).toBeNull();
    expect(after.pos.cells[idx(v, 'c1')]?.hasMoved).toBe(true);
    // With no pawns on the board, the rook on d1 now covers d8, so Black may only castle short.
    expect(notations(after)).toContain('O-O');
    expect(notations(after)).not.toContain('O-O-O');
    const back = playMove(after, 'O-O');
    expect(back.legal.some((m) => m.kind === 'castle')).toBe(false);
  });

  it('is refused when the king is checked or crosses an attacked cell', () => {
    const v = chess();
    const base = 'r3k2r/8/8/8/8/8/{}/R3K2R w KQkq - 0 1';
    const queensideOnly = legal(v, base.replace('{}', '6q1'));
    expect(queensideOnly).toContain('O-O-O');
    expect(queensideOnly).not.toContain('O-O');
    const none = legal(v, base.replace('{}', '4r3'));
    expect(none).not.toContain('O-O');
    expect(none).not.toContain('O-O-O');
  });

  it('needs the cells between king and rook to be empty', () => {
    const v = chess();
    const moves = legal(v, 'r3k2r/8/8/8/8/8/8/RN2K1NR w KQkq - 0 1');
    expect(moves).not.toContain('O-O');
    expect(moves).not.toContain('O-O-O');
  });
});

describe('en passant', () => {
  it('captures the double-stepping piece on the cell it passed', () => {
    const v = chess();
    const g = createGame(v, { fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1' });
    expect(notations(g)).toContain('e5xd6');
    const after = playMove(g, 'e5xd6');
    expect(after.pos.cells[idx(v, 'd5')]).toBeNull();
    expect(after.pos.cells[idx(v, 'd6')]?.side).toBe('white');
  });

  it('is illegal when it exposes the royal', () => {
    const v = chess();
    expect(legal(v, '7k/8/8/K2pP2r/8/8/8/8 w - d6 0 1')).not.toContain('e5xd6');
  });

  it('lasts one move only', () => {
    const v = chess();
    const g = createGame(v, { fen: '4k3/7p/8/8/3p4/8/4P3/4K3 w - - 0 1' });
    const after = play(g, 'e2-e4', 'h7-h6', 'e1-e2');
    expect(notations(after)).not.toContain('d4xe3');
  });
});

describe('promotion', () => {
  it('offers one move per option and remembers the base type', () => {
    const v = chess();
    const g = createGame(v, { fen: '4k3/P7/8/8/8/8/8/4K3 w - - 0 1' });
    const pawnMoves = notations(g).filter((n) => n.startsWith('a7'));
    expect(pawnMoves).toEqual(['a7-a8=B', 'a7-a8=N', 'a7-a8=Q', 'a7-a8=R']);
    const after = playMove(g, 'a7-a8=Q');
    const queen = after.pos.cells[idx(v, 'a8')];
    expect(queen?.type).toBe('queen');
    expect(queen?.baseType).toBe('pawn');
  });
});

describe('royal safety', () => {
  it('a pinned piece may only move along the pin line', () => {
    const v = chess();
    const moves = legal(v, '4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 1');
    expect(moves.filter((n) => n.startsWith('e2'))).toEqual(['e2-e3', 'e2-e4', 'e2-e5', 'e2-e6', 'e2xe7']);
  });

  it('checkmate ends the game and no move is accepted afterwards', () => {
    const v = chess();
    const g = play(createGame(v), 'f2-f3', 'e7-e5', 'g2-g4', 'd8-h4');
    expect(g.result).toEqual({ winner: ['black'], reason: 'checkmate', loser: 'white' });
    expect(g.legal).toEqual([]);
    expect(() => playMove(g, 'e2-e3')).toThrow(/over/);
  });

  it('illegal moves are rejected with a clear error', () => {
    const v = chess();
    expect(() => playMove(createGame(v), 'e2-e5')).toThrow(/Illegal move/);
    expect(() => playMove(createGame(v), 'e7-e5')).toThrow(/Illegal move/);
  });

  it('stalemate is a draw by default and can be made a loss', () => {
    const stalemate = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    expect(createGame(chess(), { fen: stalemate }).result).toEqual({ winner: null, reason: 'stalemate' });
    const loss = derive({ rules: ['royal-safety', { stalemate: 'loss' }] });
    expect(createGame(loss, { fen: stalemate }).result).toEqual({
      winner: ['white'],
      reason: 'stalemate',
      loser: 'black',
    });
  });
});

describe('draws by history', () => {
  it('threefold repetition', () => {
    const g = createGame(chess());
    let s = g;
    for (let i = 0; i < 2; i++) s = play(s, 'g1-f3', 'g8-f6', 'f3-g1', 'f6-g8');
    expect(s.result).toEqual({ winner: null, reason: 'repetition' });
    expect(s.ply).toBe(8);
  });

  it('fifty moves without progress', () => {
    const v = chess();
    const g = createGame(v, { fen: '4k3/8/8/8/8/8/8/4K2R w - - 99 60' });
    expect(g.result).toBeNull();
    expect(playMove(g, 'h1-h2').result).toEqual({ winner: null, reason: 'fifty-move' });
  });

  it('a capture resets the counter', () => {
    const v = chess();
    const g = createGame(v, { fen: '4k3/8/8/3r4/8/8/8/3RK3 w - - 98 60' });
    const after = playMove(g, 'd1xd5');
    expect(after.pos.halfmove).toBe(0);
    expect(after.result).toBeNull();
  });
});

describe('outcome presets', () => {
  it('winOnChecks ends the game on a check', () => {
    const v = derive({ rules: ['royal-safety', { winOnChecks: 1 }] });
    const g = createGame(v, { fen: '4k3/8/8/8/8/8/8/4K2R w - - 0 1' });
    expect(g.result).toBeNull();
    expect(playMove(g, 'h1-h8').result).toEqual({ winner: ['white'], reason: 'checks' });
  });

  it('winOnChecks counts to the required number', () => {
    const v = derive({ rules: ['royal-safety', { winOnChecks: 2 }] });
    const g = createGame(v, { fen: '4k3/8/8/8/8/8/8/4K2R w - - 0 1' });
    const first = play(g, 'h1-h8', 'e8-d7', 'h8-h7');
    expect(first.pos.checks.white).toBe(2);
    expect(first.result).toEqual({ winner: ['white'], reason: 'checks' });
  });

  it('king of the hill ends the game when a royal reaches the zone', () => {
    const v = derive({
      rules: ['royal-safety', { kingOfTheHill: { type: 'rectangle', from: 'd4', to: 'e5' } }],
    });
    const g = createGame(v, { fen: '8/8/8/8/2K5/8/8/7k w - - 0 1' });
    expect(g.result).toBeNull();
    expect(playMove(g, 'c4-d4').result).toEqual({ winner: ['white'], reason: 'zone' });
  });
});

describe('turns with several moves', () => {
  it('the side moves twice before the turn passes', () => {
    const v = derive({ turn: { movesPerTurn: 2 } });
    const one = playMove(createGame(v), 'e2-e4');
    expect(one.pos.sideToMove).toBe('white');
    expect(one.pos.movesLeft).toBe(1);
    const two = playMove(one, 'd2-d4');
    expect(two.pos.sideToMove).toBe('black');
    expect(two.pos.movesLeft).toBe(2);
  });

  it('the same piece may not move twice when forbidden', () => {
    const v = derive({ turn: { movesPerTurn: 2, samePieceTwice: false } });
    const one = playMove(createGame(v), 'e2-e4');
    expect(notations(one).some((n) => n.startsWith('e4'))).toBe(false);
  });

  it('a check must be answered with the next move', () => {
    const v = derive({ turn: { movesPerTurn: 2 } });
    const g = createGame(v, { fen: '4k3/8/8/8/8/8/4r3/4K3 w - - 0 1' });
    expect(g.legal.length).toBeGreaterThan(0);
    expect(g.legal.every((m) => 'from' in m && m.from === idx(v, 'e1'))).toBe(true);
  });

  it('a side that cannot use its remaining moves forfeits them instead of being stalemated', () => {
    // After the rook moves, only the king could move again, but b1 and b2 are covered by the rook on b8.
    const v = derive({ turn: { movesPerTurn: 2, samePieceTwice: false } });
    const g = createGame(v, { fen: '1r2k3/8/8/8/8/p7/P7/KR6 w - - 0 1' });
    const one = playMove(g, 'b1-c1');
    expect(notations(one)).toEqual(['--']);
    const two = playMove(one, '--');
    expect(two.pos.sideToMove).toBe('black');
    expect(two.result).toBeNull();
    // At the start of a turn with no move it is stalemate as usual.
    expect(createGame(v, { fen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' }).result).toEqual({ winner: null, reason: 'stalemate' });
  });

  it('passing counts as a move', () => {
    const v = derive({ turn: { movesPerTurn: 1, pass: 'always' } });
    const g = createGame(v);
    expect(notations(g)).toContain('--');
    expect(playMove(g, '--').pos.sideToMove).toBe('black');
  });

  it('a stuck side may pass only when the rule allows it', () => {
    const stuck = '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1';
    const never = derive({ rules: ['royal-safety', { stalemate: 'loss' }] });
    expect(createGame(never, { fen: stuck }).result).toMatchObject({ reason: 'stalemate' });
    const whenStuck = derive({ rules: ['royal-safety'], turn: { movesPerTurn: 1, pass: 'whenStuck' } });
    const g = createGame(whenStuck, { fen: stuck });
    expect(notations(g)).toEqual(['--']);
    expect(g.result).toBeNull();
  });
});

describe('move blocks', () => {
  it('anyEmpty reaches every empty cell and never captures', () => {
    const v = derive({ pieces: { rook: { move: [{ type: 'anyEmpty' }] } } });
    const g = createGame(v, { fen: '4k3/8/8/8/8/8/8/R3K2R w - - 0 1' });
    const targets = g.legal.flatMap((m) => (m.kind === 'move' && m.from === idx(v, 'a1') ? [m.to] : []));
    expect(targets).toHaveLength(60);
    expect(targets).not.toContain(idx(v, 'e8'));
  });

  it('walls block and jumpOver passes them', () => {
    const rules = ['royal-safety'];
    const blocked = derive({ rules, board: { modifiers: { wall: ['e4', 'd4', 'f4'] } } });
    const moves = legal(blocked, '4k3/8/8/8/8/8/3PPP2/4K3 w - - 0 1');
    expect(moves.filter((n) => n.startsWith('d2'))).toEqual(['d2-d3']);
    const jumper = derive({
      rules,
      board: { modifiers: { wall: ['d4'] } },
      pieces: { rook: { move: [{ type: 'steps', directions: 'orthogonal', distance: 'slide', jumpOver: ['wall'] }] } },
    });
    const up = legal(jumper, '4k3/8/8/8/8/3R4/8/4K3 w - - 0 1').filter((n) => /^d3-d[5-8]$/.test(n));
    expect(up).toEqual(['d3-d5', 'd3-d6', 'd3-d7', 'd3-d8']);
  });
});

describe('abilities', () => {
  it('transform is a move instead of a normal one and has limited uses', () => {
    const v = derive({
      pieces: { knight: { abilities: [{ id: 'morph', type: 'transform', into: ['rook', 'bishop'], uses: 1 }] } },
    });
    const g = createGame(v);
    expect(notations(g)).toEqual(expect.arrayContaining(['b1=B', 'b1=R', 'g1=B', 'g1=R']));
    const after = play(g, 'g1=R', 'e7-e5');
    expect(after.pos.cells[idx(v, 'g1')]?.type).toBe('rook');
    expect(notations(after)).not.toContain('g1=B');
    expect(notations(after)).toContain('b1=B');
  });

  it('teleport relocates to any empty cell and spends a use', () => {
    const v = derive({
      pieces: { knight: { abilities: [{ id: 'warp', type: 'teleport', uses: 1 }] } },
    });
    const g = createGame(v);
    expect(notations(g)).toContain('b1>>e4');
    const after = playMove(g, 'b1>>e4');
    expect(after.pos.cells[idx(v, 'e4')]?.type).toBe('knight');
    expect(after.pos.cells[idx(v, 'b1')]).toBeNull();
    expect(after.pos.cells[idx(v, 'g1')]?.uses?.warp).toBe(1);
    const again = play(after, 'e7-e5');
    expect(notations(again)).not.toContain('e4>>b1');
  });
});

describe('cell modifiers and triggers', () => {
  const rules = ['royal-safety', 'mines'];

  it('a piece arriving on a mine is removed and the mine is consumed', () => {
    const v = derive({ rules, board: { modifiers: { mine: ['e4', 'd5'] } } });
    const after = playMove(createGame(v), 'e2-e4');
    expect(after.pos.cells[idx(v, 'e4')]).toBeNull();
    expect(after.events.some((e) => e.type === 'removed' && e.cell === idx(v, 'e4'))).toBe(true);
    expect(after.pos.mods?.[idx(v, 'e4')]).toBeNull();
  });

  it('a royal may not step on a mine while royal safety is on', () => {
    const v = derive({ rules, board: { modifiers: { mine: ['e4', 'd5'] } } });
    const moves = legal(v, '8/8/8/8/3K4/8/8/7k w - - 0 1');
    expect(moves).not.toContain('d4-e4');
    expect(moves).not.toContain('d4-d5');
    expect(moves).toContain('d4-e5');
  });

  it('without royal safety the royal is destroyed and the side loses', () => {
    const v = derive({ rules: ['mines'], board: { modifiers: { mine: ['e4'] } } });
    const g = createGame(v, { fen: '8/8/8/8/3K4/8/8/7k w - - 0 1' });
    expect(playMove(g, 'd4-e4').result).toEqual({ winner: ['black'], reason: 'royal-captured', loser: 'white' });
  });

  it('the raw trigger block behaves like the mines rule', () => {
    const v = derive({
      rules: ['royal-safety'],
      board: { modifiers: { trap: ['e4'] } },
      triggers: [{ on: 'enterCell', if: { cellHas: 'trap' }, do: ['removePiece', { removeModifier: 'trap' }] }],
    });
    const after = playMove(createGame(v), 'e2-e4');
    expect(after.pos.cells[idx(v, 'e4')]).toBeNull();
    expect(after.pos.cells[idx(v, 'e3')]).toBeNull();
  });
});

describe('reserve pool', () => {
  it('captured pieces go to the hand and come back as drops', () => {
    const v = derive({ rules: ['royal-safety', 'reserve-pool'] });
    const after = play(createGame(v, { fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1' }), 'e4xd5', 'e8-e7');
    expect(after.pos.hands?.white?.pawn).toBe(1);
    const drops = after.legal.filter((m) => m.kind === 'drop');
    expect(drops).toHaveLength(61);
    const dropped = playMove(after, 'P@d4');
    expect(dropped.pos.cells[idx(v, 'd4')]?.hasMoved).toBe(true);
    expect(dropped.pos.hands?.white?.pawn ?? 0).toBe(0);
  });

  it('a promoted piece returns to the hand as its base type', () => {
    const v = derive({ rules: ['royal-safety', 'reserve-pool'] });
    const g = createGame(v, { fen: '1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1' });
    const after = play(g, 'a7xb8=N', 'e8-e7', 'e1-d1', 'e7-d8', 'd1-e1', 'd8-c8', 'e1-d1', 'c8xb8');
    expect(after.pos.hands?.white?.knight).toBe(1);
    expect(after.pos.hands?.black?.pawn).toBe(1);
    expect(after.pos.hands?.black?.knight ?? 0).toBe(0);
  });

  it('forbidImmobileDrop keeps pawns off the last rank', () => {
    const v = derive({ rules: ['royal-safety', { 'reserve-pool': { forbidImmobileDrop: true } }] });
    const after = play(createGame(v, { fen: '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1' }), 'e4xd5', 'e8-e7');
    const drops = notations(after).filter((n) => n.startsWith('P@'));
    // 61 empty cells; the last rank, e6 (blocked by the king) and d4 (blocked by the pawn) are out.
    expect(drops).toHaveLength(61 - 10);
  });
});

describe('history, saving and views', () => {
  it('undo walks back to the exact earlier states', () => {
    const g = play(createGame(chess()), 'e2-e4', 'e7-e5', 'g1-f3', 'b8-c6');
    const all = history(g);
    expect(all).toHaveLength(5);
    expect(undo(g)).toBe(all[3]);
    expect(all[0]!.prev).toBeNull();
  });

  it('a saved game replays to the same position', () => {
    const v = chess();
    const g = play(createGame(v), 'e2-e4', 'e7-e5', 'g1-f3', 'b8-c6', 'f1-b5', 'a7-a6');
    const saved = saveGame(g);
    expect(saved).toMatchObject({ variant: 'classic', version: '1.0.0', moves: ['e2-e4', 'e7-e5', 'g1-f3', 'b8-c6', 'f1-b5', 'a7-a6'] });
    expect(saved.fen).toBeUndefined();
    expect(toFen(loadGame(v, saved).pos)).toBe(toFen(g.pos));
  });

  it('a game from a custom position saves its FEN', () => {
    const v = chess();
    const start = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
    const g = play(createGame(v, { fen: start }), 'O-O');
    const saved = saveGame(g);
    expect(saved.fen).toBe(start);
    expect(toFen(loadGame(v, saved).pos)).toBe(toFen(g.pos));
  });

  it('notation is unique among the legal moves', () => {
    const v = chess();
    const g = createGame(v, { fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1' });
    const names = notations(g);
    expect(new Set(names).size).toBe(names.length);
  });

  it('FEN round-trips', () => {
    const v = chess();
    for (const f of ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1']) {
      expect(toFen(fen(v, f))).toBe(f);
    }
  });

  it('a view is plain data with check information', () => {
    const g = play(createGame(chess()), 'e2-e4', 'e7-e5', 'd1-h5', 'b8-c6', 'h5xf7');
    const view = createView(g);
    expect(view.inCheck).toBe(true);
    expect(view.checkCells).toEqual([idx(chess(), 'e8')]);
    expect(view.position.sideToMove).toBe('black');
    expect(view.history.map((h) => h.notation)).toEqual(['e2-e4', 'e7-e5', 'd1-h5', 'b8-c6', 'h5xf7']);
    expect(view.legalMoves).toHaveLength(g.legal.length);
    expect(view.variant.files).toBe(8);
    expect(isInCheck(g.pos, 'black')).toBe(true);
    expect(JSON.stringify(view).length).toBeGreaterThan(100);
  });
});
