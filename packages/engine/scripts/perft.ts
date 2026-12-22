/**
 * Deep perft for classic chess: `npm run perft` (or `npm run perft -- 6` for a custom depth on
 * the start position). Exits with code 1 when a count differs from the published number.
 */
import classic from '../../variants/variants/classic.json';
import { compileVariant, parseFen, perft } from '../src/index';

const CASES = [
  { name: 'start', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 5, nodes: 4865609 },
  { name: 'start', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', depth: 6, nodes: 119060324 },
  { name: 'kiwipete', fen: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', depth: 4, nodes: 4085603 },
  { name: 'position 3', fen: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', depth: 5, nodes: 674624 },
  { name: 'position 4', fen: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', depth: 4, nodes: 422333 },
  { name: 'position 5', fen: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', depth: 4, nodes: 2103487 },
  { name: 'position 6', fen: 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', depth: 4, nodes: 3894594 },
];

const customDepth = Number(process.argv[2]);
const cases = Number.isFinite(customDepth) && customDepth > 0
  ? CASES.filter((c) => c.name === 'start').slice(0, 1).map((c) => ({ ...c, depth: customDepth }))
  : CASES;

const chess = compileVariant(classic);
let failed = 0;
for (const { name, fen, depth, nodes } of cases) {
  const start = performance.now();
  const count = perft(parseFen(chess, fen), depth);
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  const ok = count === nodes;
  if (!ok) failed++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(12)} depth ${depth}: ${count.toLocaleString('en-US')}` +
      ` (expected ${nodes.toLocaleString('en-US')}) in ${seconds}s`,
  );
}
process.exitCode = failed > 0 ? 1 : 0;
