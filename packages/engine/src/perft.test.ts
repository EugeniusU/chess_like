import { describe, expect, it } from 'vitest';
import classic from '../../variants/variants/classic.json';
import { compileVariant } from './compile';
import { parseFen } from './fen';
import { perft } from './perft';

const chess = compileVariant(classic);

/** Reference counts from the Chess Programming Wiki. Deep levels run via `npm run perft`. */
const POSITIONS = [
  {
    name: 'start',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    nodes: { 1: 20, 2: 400, 3: 8902, 4: 197281 },
  },
  {
    name: 'kiwipete',
    fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    nodes: { 1: 48, 2: 2039, 3: 97862 },
  },
  {
    name: 'position 3',
    fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
    nodes: { 1: 14, 2: 191, 3: 2812, 4: 43238 },
  },
  {
    name: 'position 4',
    fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',
    nodes: { 1: 6, 2: 264, 3: 9467 },
  },
  {
    name: 'position 5',
    fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',
    nodes: { 1: 44, 2: 1486, 3: 62379 },
  },
  {
    name: 'position 6',
    fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',
    nodes: { 1: 46, 2: 2079, 3: 89890 },
  },
];

describe('perft: classic chess', () => {
  for (const { name, fen, nodes } of POSITIONS) {
    it(`${name} matches the published node counts`, () => {
      const pos = parseFen(chess, fen);
      for (const [depth, expected] of Object.entries(nodes)) {
        expect(perft(pos, Number(depth)), `${name} depth ${depth}`).toBe(expected);
      }
    });
  }

  it('has 20 legal moves at the start', () => {
    expect(perft(parseFen(chess, POSITIONS[0]!.fen), 1)).toBe(20);
  });
});
