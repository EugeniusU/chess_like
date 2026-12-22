# chess_like

A browser-first framework for playing and inventing **chess-like games**: one abstract game
loop, variants described as readable data, and a small vocabulary of building blocks that grows
over time. Classic chess is a first-class variant.

The design contract is [SPEC.md](SPEC.md). This file is the short version.

## Status

v1 is in development. The target of v1:

- Pure TypeScript engine (no DOM, no Node APIs) that runs in a Web Worker in the browser and
  directly in Node for tools and tests.
- Classic chess verified by perft.
- Variants as JSON with `extends`, so a new variant states only what changes.
- Probe variants: a 16×16 board with a doubled set, a small board, several moves per turn, a
  teleporting piece, a limited-use transform, mines, a reserve pool, and two outcome presets.
- Hotseat and human versus a "fun opponent" AI, with hints and undo.
- A headless runner for AI-versus-AI tests and balance statistics.

Not in v1 (reserved in the model, built later): online multiplayer, three or more players in the
UI, fog of war and hidden pieces, a visual variant editor, a custom DSL, engine-strength AI.

## Quick start

Requires Node 20 or newer.

```bash
npm install
npm run dev        # web app on http://localhost:5173
```

Other commands:

```bash
npm test                              # unit, perft (fast), invariant and self-play tests
npm run typecheck                     # TypeScript over every package
npm run perft                         # deep perft for classic chess (depth 5-6; about 3 minutes)
npm run selfplay -- --list            # the shipped variants
npm run selfplay -- --variant classic --games 20 --white search --black greedy --seed 1
npm run selfplay -- --all --games 4 --depth 2 --time 300   # every variant, quick AI
```

## Project layout

```
apps/web              browser app (React + Vite); talks only to the Worker (apps/web/src/worker)
packages/engine       schema, compiler, linter, rules, views, notation  (pure TypeScript)
packages/variants     variant definitions (JSON) and the registry
packages/ai           controllers: random, greedy, search
packages/runner       UI-agnostic game loop; self-play CLI and statistics (Node)
```

## A variant is data

`packages/variants/variants/three-check.json`:

```json
{
  "specVersion": 1,
  "id": "three-check",
  "version": "1.0.0",
  "name": "Three-check Chess",
  "description": "Win by giving check three times.",
  "extends": "classic",
  "rules": ["royal-safety", "castling", "en-passant", "threefold-repetition", { "winOnChecks": 3 }]
}
```

Unknown keys are errors, and a linter reports cross-field problems such as a setup square outside
the board. See [SPEC.md](SPEC.md) for the complete format: boards, sides, piece move patterns,
promotion, abilities, turns with several moves, rule presets, cell modifiers and triggers.

## Git workflow

Local development on `main` with short-lived feature branches:

- one topic per branch (`feat/engine-moves`, `fix/en-passant-pin`, `docs/spec-turns`);
- small commits with a Conventional Commits subject (`feat:`, `fix:`, `test:`, `docs:`,
  `chore:`, `refactor:`);
- `main` stays green: a branch is merged with `git merge --no-ff` only after `npm run typecheck`
  and `npm test` pass;
- no force-pushes, no history rewriting on `main`.
