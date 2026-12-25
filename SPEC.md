# Chess-like games framework — v1 specification

Status: **v1 implemented.** The design decisions in sections 1–4 were agreed before
implementation and are the contract for everything that follows. Sections 5–10 describe the v1
format and behaviour in detail; where the code and this document disagree, that is a bug in one
of them and should be fixed in the same commit.

`README.md` is the short version (what, how to run, where things live). This document is the
reference.


## 1. Vision

A browser-first framework for **playing and inventing chess-like games**:

- one abstract game loop that does not know any particular game;
- variants described as readable **data**, so that people who are not programmers can read a
  variant, change a number, and play their own version;
- a small **closed vocabulary of building blocks** that grows over time, so the schema stays easy
  while its power increases with every new block;
- the same engine code driving the UI, the AI and the tests, in the browser and in Node.

Classic chess is a first-class variant and the correctness reference for the engine.


## 2. Goals and non-goals for v1

Goals:

- Pure TypeScript engine package with no DOM or Node dependencies; runs in a Web Worker in the
  app and directly in Node for tools and tests.
- Classic chess with correct move generation, verified by perft against the published numbers.
- Variant format that is data (JSON), readable, and inherits from classic chess.
- Probe variants that each exercise a different part of the model: a 16×16 board with a doubled
  set, a small board with a reduced set, several moves per turn, a teleporting piece, a
  limited-use transform, mines, a reserve pool, and two outcome presets.
- Two players per game: hotseat and human versus AI. A "fun opponent" AI, hints and undo.
- A headless runner that plays AI against AI in Node, used for end-to-end tests and for balance
  statistics.

Non-goals for v1 (reserved in the model, built later):

- Online multiplayer, and games with three or more players in the UI.
- Fog of war and hidden pieces.
- A visual variant editor and variant sharing through the app.
- A custom text DSL.
- Engine-strength AI, and integration with Fairy-Stockfish or WASM engines.
- Third-party plugins (code downloaded at runtime).


## 3. Principles (confirmed decisions)

1. **A variant is data.** JSON is the canonical format. YAML import/export may come later. There
   is no custom text DSL.
2. **Write only the difference.** Every variant may `extends` another variant and states only what
   changes. Three lines are a valid variant.
3. **Closed vocabulary, never a language.** The schema has no expressions, variables or loops.
   When a mechanic is missing, a developer adds a new *building block* in code (with a doc line,
   a test and, later, an editor form). The block then becomes available to every variant from
   the schema. We do not write per-variant plugins.
4. **Two levels for authors.** Beginners use named presets with a few parameters; advanced users
   combine the raw blocks underneath. Both levels edit the same data.
5. **Five separations.** Variant definition, match setup, game state, per-seat view, and
   controllers. Pieces belong to a *side*, sides form *teams*, and a *controller* (human, AI,
   scripted) moves the pieces of a side. Two-player chess is the simplest case, not a special one.
6. **Everything a player does is a move.** Moving a piece, castling, dropping, using an ability
   and passing all go through the same game loop, so the UI, the AI and the runner treat them
   alike.
7. **Truth versus view.** The engine keeps the full state. Each seat receives a *view*. The UI
   and the AI only ever read views and legal moves.
8. **The engine is pure.** Applying a move returns a new state and a list of events. Nothing is
   mutated in place, which gives undo, replay and search for free.
9. **Easy beats powerful.** If a feature cannot be both easy in the schema and powerful, the
   power moves to code (a new block), not into the schema.

A rule of thumb for where something lives: **the moment a schema would need an expression string,
it is code.**


## 4. Architecture

```
apps/web              browser app (React + Vite). Talks only to the Worker.
packages/engine       pure TypeScript: schema, compiler, linter, rules, views, notation
packages/variants     variant definitions (JSON) and the registry that compiles them
packages/ai           controllers: random, greedy, search
packages/runner       UI-agnostic game loop; self-play CLI and statistics (Node)
```

### 4.1 Engine contract

```ts
compileVariant(raw, { resolve })        // validate, resolve `extends`, precompute tables
lintVariant(variant)                    // cross-field errors and warnings
createGame(variant, { fen? })           // GameState = position + history
legalMoves(position)                    // Move[] for the side to move
applyMove(position, move)               // { position, events }   (pure, no history bookkeeping)
playMove(gameState, move | notation)    // GameState  (validates, records history and result)
resolve(position, legalMoves?)          // Result | null — every rule except repetition
createView(gameState, forSide?)         // View — what a seat is allowed to see
history(gameState) / undo(gameState)    // earlier states (persistent linked list, O(1) undo)
saveGame(gameState) / loadGame(variant) // { variant, version, fen?, moves[] } and back
moveToNotation / toFen / parseFen       // text forms
perft(position, depth)                  // move-generation node count
invariantViolations(pos, prev?, events?) // consistency checks used by tests and self-play
```

- A **position** is a serializable snapshot: board cells, hands, side to move, moves left in the
  turn, en-passant target, counters. `legalMoves`, `applyMove` and `resolve` work on positions
  alone, so the AI can search without touching history.
- A **game state** is a position plus a persistent history (previous states, notation, position
  keys). Repetition detection needs history and lives at this level.
- A **view** is plain data: the variant description, the position, legal moves, check
  information, the result and the move list. In v1 `createView` returns everything to every seat;
  fog-of-war presets will censor it later without changing any consumer.

### 4.2 Controllers and the runner

```ts
interface Controller { choose(ctx: { view: View }): Move | Promise<Move> }
runGame({ variant, controllers, maxPlies?, fen? }) → { result, reason, plies, moves, ... }
```

The app plugs in a human controller (resolved from UI events) and AI controllers (in the Worker).
Tests plug in two AIs and run thousands of games in Node.

### 4.3 Web Worker

The app's UI thread never imports the engine. The Worker owns the game state, runs the AI, and
answers requests (`new`, `view`, `move`, `undo`, `hint`) with views. This keeps the UI responsive
and is the right place for hidden information later.


## 5. Variant format (v1)

A variant is a JSON object. Unknown keys are errors, so typos are caught when the file is loaded.
Keys marked "optional" may be omitted when the variant `extends` another one that provides them.

```jsonc
{
  "specVersion": 1,            // format version; defaults to 1
  "id": "three-check",         // unique, lowercase
  "version": "1.0.0",
  "name": "Three-check Chess",
  "description": "Win by giving check three times.",
  "extends": "classic",        // optional: id of the base variant
  "basedOn": { "id": "classic", "version": "1.0.0" },   // optional, informational

  "board":   { "geometry": "square", "files": 8, "ranks": 8,
               "modifiers": { "mine": ["c4", "f5"] } },  // modifiers optional
  "sides":   [ { "id": "white", "name": "White", "forward": "up" },
               { "id": "black", "name": "Black", "forward": "down" } ],
  "turnOrder": ["white", "black"],          // optional, default: sides in order
  "teams":    [["white"], ["black"]],       // optional, default: every side alone

  "pieces":  { /* section 5.2 */ },
  "setup":   { /* section 5.3 */ },

  "turn":    { "movesPerTurn": 1, "pass": "never", "samePieceTwice": true },  // optional
  "rules":   [ /* section 5.4 */ ],
  "triggers": [ /* section 5.5 */ ]         // optional, raw building blocks
}
```

### 5.1 `extends` and merge rules

- Objects merge recursively by key. Arrays and all other values are replaced wholesale.
- Setting an inherited key to `null` removes it (for example `"mirror": null` to stop mirroring).
- `id`, `version` and `extends` always come from the variant itself, never from its base.
- A variant that only `extends` and changes `id`, `name` and `rules` is complete.
- `setup.<side>.mirror` is resolved after the merge, so a child that changes one side's setup
  automatically moves the mirrored side too.
- Cycles are compile errors.

### 5.2 Board, sides and pieces

**Board.** v1 has one geometry: a square grid of `files` × `ranks`. Cells are named by file
letter and rank number (`a1` is the bottom-left corner), `"a2..h3"` is the inclusive rectangle
from `a2` to `h3`. A cell can carry named **modifiers** (section 5.6).

**Sides.** `forward` is `up` (towards rank 1 → higher ranks) or `down`. All piece directions are
relative to the side's forward. More orientations (for three or more players on one board) are a
later addition.

**Pieces.**

```jsonc
"pawn": {
  "name": "Pawn",            // optional display name
  "symbol": "P",             // one capital letter; used in notation and FEN; default: first letter
  "value": 100,              // relative strength, used by the AI and by statistics
  "royal": false,            // true for the piece whose loss ends the game
  "move": [
    { "type": "steps", "directions": ["forward"], "distance": 1, "captures": "none" },
    { "type": "steps", "directions": ["forward"], "distance": 2, "captures": "none",
      "onlyIfNeverMoved": true },
    { "type": "steps", "directions": ["forwardLeft", "forwardRight"], "distance": 1,
      "captures": "only" }
  ],
  "promote":   { "zone": { "type": "lastRanks", "count": 1 },
                 "to": ["queen", "rook", "bishop", "knight"], "optional": false },
  "abilities": [ { "id": "morph", "type": "transform", "into": ["rook", "bishop"], "uses": 1 } ]
}
```

Move patterns:

| Pattern | Meaning |
|---|---|
| `{ "type": "steps", "directions", "distance", "captures", "onlyIfNeverMoved", "jumpOver" }` | Walk up to `distance` cells (or `slide` = until blocked) along each direction. |
| `{ "type": "leap", "offsets": [[1, 2], [-1, 2], …] }` | Jump to each offset `[file, rank]` (relative to forward); intermediate cells do not matter. |
| `{ "type": "anyEmpty" }` | Move to any empty cell. Never captures. |

- `directions`: one or more of `forward`, `backward`, `left`, `right`, `forwardLeft`,
  `forwardRight`, `backLeft`, `backRight`, or the groups `orthogonal`, `diagonal`, `all`.
- `captures`: `both` (default), `none` (may not capture), `only` (may only capture).
- `onlyIfNeverMoved`: the pattern is available only while the piece has never moved.
- `jumpOver`: cell modifiers that this pattern ignores (see walls).
- `distance`: an integer, or `slide`.

`promote`: when a move ends inside `zone`, the piece may (or must) become one of `to`. Zones:
`{ "type": "lastRanks", "count": n }` (the n ranks farthest in the side's forward direction),
`{ "type": "rectangle", "from": "d4", "to": "e5" }`, `{ "type": "cells", "cells": [...] }`.

`abilities` (v1):

| Ability | Effect |
|---|---|
| `{ "id", "type": "transform", "into": [...], "uses": n }` | Instead of a move, become one of `into`. |
| `{ "id", "type": "teleport", "uses": n }` | Instead of a move, relocate to any empty cell. |

### 5.3 Setup

```jsonc
"setup": {
  "white": { "king": ["e1"], "rook": ["a1", "h1"], "pawn": ["a2..h2"], "knight": ["b1", "g1"] },
  "black": { "mirror": "white" }
}
```

Every side must have an entry (possibly only `mirror`). Two pieces may not share a cell.

### 5.4 Turn

`{ "movesPerTurn": 1, "pass": "never", "samePieceTwice": true }`

- `movesPerTurn`: how many moves (or passes) a side makes before the turn passes. Default 1.
- `pass`: `never` (default), `always`, or `whenStuck` (only when no other move exists). A pass
  counts as one move.
- `samePieceTwice`: when `false`, a piece may not move twice in one turn. Castling counts for
  both the king and the rook.

### 5.5 Rules (named presets)

A rule is a name, or a name with parameters. Later rules may override earlier ones of the same
kind.

| Rule | Effect |
|---|---|
| `"royal-safety"` | A side may not end a move with a royal attacked by an enemy team, or without any royal. |
| `"castling"` or `{ "castling": { "rook": "rook" } }` | The royal may castle once with each never-moved piece of the given type (details in 6.3). |
| `"en-passant"` | A piece that just made a double step may be captured as if it had moved one step. |
| `"fifty-move"` or `{ "fifty-move": { "plies": 100 } }` | Draw after that many plies without a capture, pawn move, drop or ability. |
| `"threefold-repetition"` | Draw when the same position occurs three times at the start of a turn. |
| `"reserve-pool"` or `{ "reserve-pool": { "forbidImmobileDrop": true } }` | Captured pieces go to the capturer's hand and may be dropped back as a move. |
| `"mines"` | A piece arriving on a mined cell is removed; the mine is consumed. |
| `{ "winOnChecks": n }` | Give check n times to win. |
| `{ "kingOfTheHill": zone }` | End your turn with a royal inside the zone to win. |
| `{ "stalemate": "draw" }` or `{ "stalemate": "loss" }` | What happens to a side with no legal move that is not in check. Default: draw. |

### 5.6 Cell modifiers and triggers (raw building blocks)

`board.modifiers` maps a modifier name to its cells. v1 knows two modifiers:

- `wall`: cannot be entered and stops sliding patterns. A pattern listing `wall` in `jumpOver`
  passes over walls. Walls are always active; they are part of the board.
- `mine`: has no meaning by itself. The `"mines"` rule is sugar for this trigger:

```jsonc
"triggers": [
  { "on": "enterCell", "if": { "cellHas": "mine" }, "do": ["removePiece", { "removeModifier": "mine" }] }
]
```

v1 implements exactly one trigger point (`enterCell`: a piece arrives at a cell by a move, a
castle, a drop or a teleport), one condition (`cellHas`), and two effects (`removePiece` removes
the arriving piece; `removeModifier` removes the modifier from that cell in this game). Triggers
never fire other triggers in v1.

### 5.7 Versions and sharing

- A variant has an `id` and a `version`; published versions are immutable, and edits create a new
  version or a fork with `basedOn`.
- A saved game is `{ "variant": id, "version", "moves": [notation…] }` plus, for robustness, the
  embedded definition. Replays stay valid when the variant changes later.
- Schema-only variants are data and are safe to share. Building blocks are code that ships with
  the app and is registered by name; a variant may only refer to registered blocks.
- The schema itself has `specVersion`; a change that breaks old files bumps it and comes with a
  migration.

### 5.8 Shipped variants

Every variant except `classic` and the two board sizes is a few lines on top of `classic`.

```json
{ "id": "right-to-pass", "name": "Right to Pass", "extends": "classic",
  "turn": { "movesPerTurn": 1, "pass": "always" } }
```

| Id | Name | What it exercises |
|---|---|---|
| `classic` | Chess | Reference; perft-verified. |
| `three-check` | Three-check Chess | Outcome preset with a counter (`winOnChecks`). |
| `king-of-the-hill` | King of the Hill | Outcome preset with a zone. |
| `double-move` | Double-move Chess | Two moves per turn, not with the same piece. |
| `warp-knights` | Warp Knights | Teleport ability with two uses per piece. |
| `shapeshifters` | Shapeshifters | Transform ability with one use per piece. |
| `minefield` | Minefield | Cell modifier with the `mines` trigger. |
| `pool` | Pool Chess | Reserve pool with drops; no immobile drops.
| `right-to-pass` | Right to Pass | Passing at any time (`pass: always`). |
| `mini` | Mini Chess 6×6 | Small board, reduced army. |
| `grand-16` | Grand 16×16 | Large board, doubled army (also a performance probe). |

### 5.9 Match setup (not part of the variant)

Who plays which side is configuration of a match, not a rule:

```jsonc
{ "variant": "classic",
  "seats": { "white": "human", "black": { "type": "ai", "kind": "search", "depth": 3 } } }
```

v1 allows one controller per side: `human`, or `ai` with kind `random`, `greedy` or `search`.
Advisor roles ("hints only") and partial control ("the AI plays my rooks") are later features;
the model already allows several controllers per side.


## 6. Game semantics

### 6.1 Legal moves

1. Generate pseudo-legal moves for the side to move: piece moves from patterns, castling,
   en passant, drops, abilities, pass.
2. If `royal-safety` is on and the side has royals: apply each candidate to a copy and discard it
   when afterwards a royal is attacked by an enemy team or the side has no royal left (for
   example, a royal stepping on a mine).
3. What remains is `legalMoves(position)`. When it is empty, the game ends (6.7).

A piece may never capture a piece of its own team. In two-player games every side is its own
team, so this is the familiar rule.

### 6.2 Turns with several moves

- Every single move must keep the mover's own royals safe, so a side in check must deal with it
  with its next move.
- "Check" and the `winOnChecks` counter are evaluated only at the **end** of a turn, when the
  next side is about to move.
- A side that cannot use its remaining moves forfeits them: the engine offers a pass (`--`)
  instead of declaring it stalemated mid-turn. Stalemate and checkmate apply only when a side
  has no move at the **start** of its turn.
- `movesLeft` in the position tells how many moves the side still has.

### 6.3 Castling

Conditions: the castling king is the side's royal; king and rook belong to the same side, sit on
the same rank, have never moved, and have at least two cells between them; all cells between them
are empty; the king's cell and the two cells it crosses are not attacked by an enemy team. The
king moves two cells towards the rook; the rook lands next to the king's new cell. It counts as
one move and both pieces are marked as moved. Notation `O-O` (towards the higher file) and
`O-O-O`.

### 6.4 En passant

After a double step by a piece with a `onlyIfNeverMoved` distance-2 pattern, the cell it passed
over is the en-passant target for the **next move only**. An enemy piece with a capture-only
pattern that reaches that target may capture it, removing the double-stepping piece from the cell
behind. (Capture-only, because for a pattern that could also move there quietly the move would be
ambiguous.)

### 6.5 Promotion

A move that ends in the piece's promotion zone produces one move per option in `to` (plus the
unpromoted move when `optional` is true). A promoted piece remembers its `baseType`, which is
what returns to a hand when it is captured, and cannot promote again.

### 6.6 Reserve pool

With `reserve-pool`, a captured piece goes to the capturing side's hand as its `baseType`. A drop
is a move that places a hand piece on any empty, non-wall cell. Dropped pieces count as moved.
With `forbidImmobileDrop`, a piece may not be dropped on a cell where it would have no move.

### 6.7 Result

`resolve` checks in this order and stops at the first hit:

1. A side that started with royals has none left: that side loses (`royal-captured`).
2. `winOnChecks`: a side reached the required number of checks: that side wins (`checks`).
3. `kingOfTheHill`: a royal stands in the zone: that side wins (`zone`).
4. The side to move has no legal move: in check, it loses (`checkmate`); otherwise `stalemate`,
   a draw or a loss depending on the rule.
5. `fifty-move`: draw (`fifty-move`).
6. (`threefold-repetition`, history level): draw (`repetition`).

A result is `{ "winner": [side…], "reason" }`, or `{ "winner": null, "reason" }` for a draw.

### 6.8 Notation

| Move | Notation |
|---|---|
| Piece move, capture | `e2-e4`, `e2xd4` |
| Promotion | `e7-e8=Q`, `e7xd8=Q` |
| Castling | `O-O`, `O-O-O` |
| Drop | `Q@e4` |
| Transform ability | `g1=Q` |
| Teleport ability | `g1>>e4` |
| Pass | `--` |

A position can also be written in FEN for variants with exactly two sides and unique piece
symbols (the first side in capitals, the second in lower case). FEN has no "moved" flag, so a
loaded piece counts as never moved only when it stands on a cell where the variant's own setup
places that piece type for that side; the castling field refines this for kings and rooks.

### 6.9 Repetition

A position key contains every cell (piece type, side, base type), the hands, the side to move,
the moves left in the turn, the en-passant target when a capture is actually available, the
remaining cell modifiers, and two things that change which moves are legal: "never moved" flags
of piece types that have a never-moved pattern, and the castlings still available. Flags of
other pieces are ignored, so a knight that moved away and back does not make a new position.
Positions are compared only at the start of turns. Search back stops at the last irreversible
move (capture, pawn-type move, drop, ability, mine).


## 7. Building blocks: status

| Block | v1 | Later |
|---|---|---|
| Move patterns | `steps`, `leap`, `anyEmpty` | hoppers, cannon-style captures, multi-jump |
| Piece features | `promote`, `royal`, abilities `transform` and `teleport` | cooldowns, resource costs (energy), revive, transfer |
| Cell modifiers | `wall`, `mine` | terrain that changes movement |
| Triggers | `enterCell` + `cellHas` + `removePiece` / `removeModifier` | `turnStart`, `onCapture`, more conditions and effects |
| Rules | the ten in 5.5 | extinction, racing goals, mandatory capture, insufficient material, shogi drop restrictions |
| Turn | `movesPerTurn`, `pass`, `samePieceTwice` | — |
| Players | sides and teams in the model; two sides in the UI | three or more players, elimination, dynamic alliances |
| Information | `createView(state, forSide)` is in the API | fog of war (static, explored), hidden pieces, move attempts |
| Authoring | JSON files | form editor, rule cards, sharing by URL |

Every new block must come with: engine code, a doc line here, a unit test, and a probe variant
that uses it.


## 8. AI

- A controller receives the game state the seat may see and returns a move; randomness comes from
  a seeded source passed in, so games are reproducible.
- `random`: uniform choice among legal moves.
- `greedy`: looks one move ahead with a capture-only follow-up, so it takes free material and
  avoids obvious blunders, but varies a lot (moves within 80 points of the best are picked at
  random).
- `search`: iterative-deepening alpha-beta from the mover's team perspective with material
  evaluation (piece `value`, hand pieces at 90 %), capture-first move ordering, a capture-only
  quiescence search at the horizon, depth 3 (2 when the position has more than 50 moves) and a
  time budget (default 1.2 s). Moves within 15 points of the best are picked at random.
- Every controller also exposes `rank(state)`, the scored move list, which powers hints.
- The search works on teams, so it is ready for several players: a node maximizes when the side
  to move is on the root's team and minimizes otherwise.
- v1 AI is a fun opponent, not a strong one. Replacing it does not change any interface.


## 9. Runner, tests and statistics

- **Perft.** Move-generation counts for classic chess must match the published numbers:

  | Position | Depth | Nodes |
  |---|---|---|
  | Start | 4 / 5 / 6 | 197,281 / 4,865,609 / 119,060,324 |
  | Kiwipete `r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -` | 3 / 4 | 97,862 / 4,085,603 |
  | `8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -` | 4 / 5 | 43,238 / 674,624 |
  | `r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1` | 3 / 4 | 9,467 / 422,333 |
  | `rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8` | 3 / 4 | 62,379 / 2,103,487 |
  | `r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10` | 3 / 4 | 89,890 / 3,894,594 |

  The fast suite runs the lower depths; `npm run perft` runs the deep ones.
- **Unit tests** for every rule and block, using hand-made positions (FEN).
- **Invariants** (property-based, random playouts on every shipped variant): no two pieces share a
  cell; every piece has a valid side and type; piece counts change only through declared effects;
  replaying a move list reproduces the final position; walking back the history returns to the
  exact earlier state; every generated move passes an independent slow legality oracle.
- **End-to-end self-play**: every shipped variant plays N seeded games to the end with no
  exception, no invalid state and no hang. A failing game prints its move list, which is the
  repro.
- **Statistics** (`npm run selfplay`): result distribution, win rate per side, average length,
  how games end, captures per piece type, checks. Numbers describe the AI as much as the rules;
  compare variants only with the same AI and settings, and use seeds:

  ```bash
  npm run selfplay -- --list
  npm run selfplay -- --variant classic --games 20 --white search --black greedy --seed 1
  npm run selfplay -- --all --games 4 --depth 2 --time 300 --quiet
  ```

  The runner checks the invariants after every move, so a self-play game that breaks one fails
  with its move list.
- **End-to-end tests** play seeded AI-vs-AI games on every shipped variant and require every game
  to finish (weak AI can shuffle for hundreds of plies; the fifty-move rule ends such games).


## 10. Web app (v1)

- Pick a variant; see its description and board size.
- New game: for each side choose human or AI (random, greedy, search with depth and time).
- Board rendered from the variant's geometry; pieces as coloured tokens with the piece symbol.
- Click a piece to see its legal targets; click a target to move. Promotion and transform choices
  appear as a small menu. Hand pieces can be clicked to drop.
- Side panel: side to move, moves left, check, result, captured and hand pieces, move list.
- Undo (in hotseat one move; against an AI back to the start of the human's previous turn),
  hint (an arrow with the search AI's suggestion for the side to move), flip board, new game.
- Everything above runs against the Worker; the UI thread holds no engine code. The Worker owns
  the state, plays the AI moves (after a short pause so the last move is visible), and answers
  with views. Hints are computed in the Worker too.


## 11. Roadmap

1. **v1 (this document).**
2. **Authoring and information**: form editor with rule cards and JSON mode, sharing by URL,
   fog of war, hidden pieces, more building blocks driven by real variants.
3. **More players**: three or more seats in the UI, advisor and partial-control roles, teams,
   elimination, dynamic alliances.
4. **Online**: authoritative server reusing the engine, rooms, accounts, saved games.
5. **Strength**: WASM engine or Fairy-Stockfish integration for the variants it supports.


## 12. Glossary

- **Variant**: the complete rules of a game as data.
- **Side**: an army; pieces belong to exactly one side.
- **Team**: a group of sides that share a result. A piece may never capture a teammate.
- **Seat / controller**: who decides the moves of a side: a human, an AI, or a script.
- **Royal**: the piece whose loss ends the game; a flag, not a piece type.
- **Block**: one kind of thing the schema can express: a move pattern, an effect, a condition, a
  trigger point, a rule preset.
- **Preset**: a named rule with a few parameters, built from blocks.
- **Position**: a serializable snapshot of a game at one moment.
- **View**: what one seat is allowed to see of a game state.
