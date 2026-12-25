# chess_like

A browser-first framework for playing and inventing **chess-like games**: one abstract game
loop, variants described as readable data, and a small vocabulary of building blocks that grows
over time. Classic chess is a first-class variant.

The design contract is [SPEC.md](SPEC.md). This file is the short version.

## Status

**v1 is implemented and verified on `main`, together with the variant editor.**

- **Engine** (`packages/engine`): pure TypeScript, no DOM or Node APIs. Variants are JSON with
  `extends`, validated by Zod and linted. Move generation of classic chess matches the published
  perft counts on all six reference positions, including the start position at depth 6
  (119,060,324 nodes).
- **Eleven variants ship with the app**: Chess, Three-check, King of the Hill, Double-move, Warp
  Knights (teleporting knights), Shapeshifters (bishops that transform), Minefield, Pool Chess
  (drops from a captured pool), Right to Pass, Mini Chess 6×6 and Grand 16×16. All but the two
  board sizes are a few lines on top of Chess.
- **Web app** (`apps/web`): play against a human (hotseat) or an AI (random, greedy, search), on
  any shipped variant or one of your own: click to move, promotion and ability choices, drops,
  pass, undo, hint, flip, move list, result banner, the rules in plain words. The engine runs in a
  Web Worker; the play UI only receives views.
- **Variant editor** (`#/editor`): switch named rules on and off with their parameters, change
  the board size and the turn options, read the rules as cards, and see the JSON next to it.
  Errors come with a suggestion for typos. Save variants in your browser ("My variants"), share
  them as links, import and export files.
- **AI** (`packages/ai`): a fun opponent, not a strong one.
- **Runner and statistics** (`packages/runner`): `npm run selfplay` plays AI against AI in Node
  and reports results; every shipped variant finishes seeded games without breaking an invariant.

Verification at the time of writing: `npm run typecheck` is clean, `npm test` passes 159 tests,
`npm run build` succeeds.

Sample statistics (greedy vs greedy, 10 seeded games per variant; the numbers describe this weak
AI as much as the rules):

| Variant | White wins | Black wins | Draws | Games ended by |
|---|---|---|---|---|
| Chess | 50% | 30% | 20% | checkmate, fifty-move |
| Three-check | 80% | 20% | 0% | checks |
| King of the Hill | 50% | 50% | 0% | zone |
| Double-move | 40% | 50% | 10% | checkmate |
| Warp Knights | 10% | 80% | 10% | checkmate |
| Shapeshifters | 60% | 30% | 10% | checkmate |
| Minefield | 40% | 50% | 0% | checkmate (1 game cut off at 1500 plies) |
| Pool Chess | 20% | 80% | 0% | checkmate |
| Right to Pass | 50% | 40% | 10% | checkmate, fifty-move |
| Mini Chess 6×6 | 30% | 50% | 20% | checkmate, fifty-move |
| Grand 16×16 | 40% | 30% | 30% | checkmate, fifty-move |

Not built yet (reserved in the model): online multiplayer, three or more players in the UI, fog
of war and hidden pieces, forms for pieces and the starting position in the editor, a custom DSL,
engine-strength AI.

## Quick start

Requires Node 20 or newer.

```bash
npm install
npm run dev        # web app on http://localhost:5173
```

`http://localhost:5173/#/editor` is the variant editor: start from Chess, switch on "Win on
checks", set the number of checks, press Play.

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
apps/web              browser app (React + Vite); talks only to the Worker (apps/web/src/worker);
                      the editor's model is in apps/web/src/editor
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

## Make it your own

The variant editor writes the same kind of file. It always keeps the difference from the base
variant, so a saved variant is as short as the one above.

- **Form**: the named rules and turn options as switches and fields, generated from the engine's
  preset table.
- **Cards**: the rules as they are now, in sentences.
- **JSON**: the variant itself, with errors and suggestions under it.

Saved variants live in the browser's local storage ("My variants" in the New game dialog). A share
link carries the whole variant in the URL and plays anywhere the app is open; it needs no server.

## Git workflow

Local development on `main` with short-lived feature branches:

- one topic per branch (`feat/engine-moves`, `fix/en-passant-pin`, `docs/spec-turns`);
- small commits with a Conventional Commits subject (`feat:`, `fix:`, `test:`, `docs:`,
  `chore:`, `refactor:`);
- `main` stays green: a branch is merged with `git merge --no-ff` only after `npm run typecheck`
  and `npm test` pass;
- no force-pushes, no history rewriting on `main`.
