/**
 * Self-play CLI: AI against AI in Node, with statistics.
 *
 *   npm run selfplay -- --list
 *   npm run selfplay -- --variant classic --games 20 --white search --black greedy --seed 1
 *   npm run selfplay -- --all --games 4 --depth 2 --time 300
 */
import type { CompiledVariant } from '@chesslike/engine';
import { createAi, seededRandom } from '@chesslike/ai';
import type { AiKind } from '@chesslike/ai';
import { listVariants, registry } from '@chesslike/variants';
import { aggregate, formatStats, runGame } from './index';
import type { Controller, GameRecord } from './index';

interface Args {
  variant: string;
  games: number;
  white: AiKind;
  black: AiKind;
  depth: number;
  time: number;
  seed: number;
  maxPlies: number;
  all: boolean;
  list: boolean;
  quiet: boolean;
  help: boolean;
  controllers: Record<string, AiKind>;
}

const KINDS: AiKind[] = ['random', 'greedy', 'search'];

function parseArgs(argv: string[]): Args {
  const args: Args = {
    variant: 'classic',
    games: 10,
    white: 'search',
    black: 'greedy',
    depth: 0,
    time: 1200,
    seed: 1,
    maxPlies: 600,
    all: false,
    list: false,
    quiet: false,
    help: false,
    controllers: {},
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = (): string => {
      const next = argv[i + 1];
      if (next === undefined) throw new Error(`"${arg}" needs a value.`);
      i++;
      return next;
    };
    switch (arg) {
      case '--variant': args.variant = value(); break;
      case '--games': args.games = toNumber(value(), 'games'); break;
      case '--white': args.controllers.white = args.white = toKind(value()); break;
      case '--black': args.controllers.black = args.black = toKind(value()); break;
      case '--depth': args.depth = toNumber(value(), 'depth'); break;
      case '--time': args.time = toNumber(value(), 'time'); break;
      case '--seed': args.seed = toNumber(value(), 'seed'); break;
      case '--max-plies': args.maxPlies = toNumber(value(), 'max-plies'); break;
      case '--all': args.all = true; break;
      case '--list': args.list = true; break;
      case '--quiet': args.quiet = true; break;
      case '--help': case '-h': args.help = true; break;
      default:
        // --side=<kind> for variants with other side ids (e.g. --red=random)
        if (arg.startsWith('--') && arg.includes('=')) {
          const [key, kind] = arg.slice(2).split('=', 2) as [string, string];
          if (key === 'white' || key === 'black') throw new Error(`Use "--${key} ${kind}".`);
          args.controllers[key] = toKind(kind);
        } else throw new Error(`Unknown argument "${arg}". Try --help.`);
    }
  }
  return args;
}

function toNumber(text: string, name: string): number {
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) throw new Error(`"--${name}" needs a non-negative number.`);
  return n;
}

function toKind(text: string): AiKind {
  if (!(KINDS as string[]).includes(text)) throw new Error(`Unknown AI kind "${text}"; use ${KINDS.join(', ')}.`);
  return text as AiKind;
}

const HELP = `Usage: npm run selfplay -- [options]

  --variant <id>    variant to play (default classic); --list shows all
  --games <n>       number of games (default 10)
  --white <kind>    AI for white: random | greedy | search (default search)
  --black <kind>    AI for black (default greedy)
  --<side>=<kind>   AI for a side with another id
  --depth <n>       search depth; 0 = automatic (default 0)
  --time <ms>       search time budget per move (default 1200)
  --seed <n>        first seed; game i uses seed + i (default 1)
  --max-plies <n>   cut games off after this many plies (default 600)
  --all             run every shipped variant
  --quiet           print only the summary lines
  --help            this text
`;

async function playSeries(variant: CompiledVariant, kinds: Record<string, AiKind>, args: Args, seedBase: number): Promise<GameRecord[]> {
  const records: GameRecord[] = [];
  for (let game = 0; game < args.games; game++) {
    const seed = seedBase + game;
    const controllers: Record<string, Controller> = {};
    variant.sides.forEach((side, index) => {
      const kind = kinds[side.id] ?? (index % 2 === 0 ? 'search' : 'greedy');
      const ai = createAi({ kind, depth: args.depth, timeMs: args.time });
      const random = seededRandom(seed * 7919 + index * 104729 + 1);
      controllers[side.id] = { name: ai.label, choose: (ctx) => ai.choose({ state: ctx.state, random }) };
    });
    const record = await runGame({ variant, controllers, maxPlies: args.maxPlies });
    records.push(record);
    if (!args.quiet) {
      const result =
        record.result === null
          ? 'unfinished'
          : record.result.winner === null
            ? 'draw'
            : record.result.winner.map((s) => variant.side.get(s)?.name ?? s).join(' & ') + ' wins';
      console.log(
        `game ${String(game + 1).padStart(3)}: ${result.padEnd(12)} by ${record.reason.padEnd(11)} after ${record.plies} plies  (seed ${seed})`,
      );
    }
  }
  return records;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }
  if (args.list) {
    for (const entry of registry.values()) {
      const v = entry.variant;
      console.log(`${v.id.padEnd(16)} ${String(v.files).padStart(2)}×${String(v.ranks).padEnd(3)} ${v.name} — ${v.description ?? ''}`);
    }
    return;
  }

  const variants = args.all
    ? listVariants()
    : [registry.get(args.variant)?.variant ?? fail(`Unknown variant "${args.variant}". Try --list.`)];

  let failed = false;
  for (const variant of variants) {
    const started = Date.now();
    const records = await playSeries(variant, args.controllers, args, args.seed);
    const stats = aggregate(records, variant);
    console.log(formatStats(stats, variant, args.all ? variant.name : undefined));
    console.log(`  time: ${((Date.now() - started) / 1000).toFixed(1)}s`);
    if (stats.unfinished > 0) failed = true;
  }
  if (failed && !args.quiet) {
    console.log('\nSome games were cut off by the move limit; raise --max-plies or use stronger AI.');
  }
}

function fail(message: string): never {
  throw new Error(message);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
