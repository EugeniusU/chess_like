import { describe, expect, it } from 'vitest';
import { compileVariant, flattenVariant, validateVariant, variantCards } from './index';
import { RULE_PRESETS, findRule, readParam, ruleEnabled, setRule, TURN_PARAMS, turnParamValue } from './blocks';
import { compactCells, resolvedSetup, thinVariant } from './diff';
import { CLASSIC, chess, derive } from './testing';
import type { VariantDef } from './schema';

const cardsOf = (def: VariantDef) => variantCards(def);
const texts = (def: VariantDef) => cardsOf(def).map((card) => card.text);
const card = (def: VariantDef, title: string) => cardsOf(def).find((c) => c.title === title)?.text ?? '';

describe('rule cards', () => {
  it('describe classic chess in sentences', () => {
    const def = chess().def;
    expect(card(def, 'Board')).toBe('8×8 board.');
    expect(card(def, 'Pawn (P)')).toBe(
      'Moves one square forward without capturing. Moves two squares forward on its first move without capturing. Captures one square diagonally forward. Becomes a Queen, Rook, Bishop or Knight on the last rank. Worth 100.',
    );
    expect(card(def, 'Knight (N)')).toBe('Leaps like a knight. Worth 310.');
    expect(card(def, 'Rook (R)')).toBe('Moves any number of squares orthogonally. Worth 500.');
    expect(card(def, 'King (K)')).toBe('Moves one square in any direction. Is royal: the game is lost without it.');
    expect(card(def, 'Turns')).toBe('White moves first, then Black. One move per turn.');
    expect(card(def, 'Winning')).toBe('A side wins by checkmate.');
    expect(card(def, 'Draws and other endings')).toBe(
      'Stalemate (no legal move and not in check) is a draw; the same position three times is a draw; 100 plies without a capture or a pawn move is a draw.',
    );
    expect(card(def, 'Castling')).toContain('castle once with each rook');
    expect(card(def, 'En passant')).toContain('double step');
  });

  it('follow the blocks of a variant', () => {
    expect(card(derive({ turn: { movesPerTurn: 2, samePieceTwice: false } }).def, 'Turns')).toBe(
      'White moves first, then Black. Two moves per turn, never with the same piece twice.',
    );
    expect(card(derive({ turn: { movesPerTurn: 1, pass: 'always' } }).def, 'Turns')).toBe(
      'White moves first, then Black. One move per turn. A side may skip a move instead of playing (not while in check).',
    );
    const mines = derive({ board: { modifiers: { mine: ['e5', 'd4', 'e4', 'd5'] } }, rules: ['royal-safety', 'mines'] }).def;
    expect(card(mines, 'Board')).toBe('8×8 board. Mine cells on d4, e4, d5, e5.');
    expect(card(mines, 'Mines')).toContain('the mine is spent');
    const hill = derive({ rules: ['royal-safety', { kingOfTheHill: { type: 'rectangle', from: 'd4', to: 'e5' } }] }).def;
    expect(card(hill, 'Winning')).toBe('A side wins by checkmate or by ending your turn with the king on d4..e5.');
    expect(card(derive({ rules: ['royal-safety', { winOnChecks: 3 }] }).def, 'Winning')).toBe(
      'A side wins by checkmate or after giving check three times.',
    );
    expect(card(derive({ rules: [{ 'reserve-pool': { forbidImmobileDrop: true } }] }).def, 'Pool')).toContain(
      'but not where the piece would have no move',
    );
    const abilities = derive({
      pieces: {
        knight: { abilities: [{ id: 'warp', name: 'Warp', type: 'teleport', uses: 2 }] },
        bishop: { abilities: [{ id: 'morph', name: 'Change shape', type: 'transform', into: ['rook', 'knight'], uses: 1 }] },
      },
    }).def;
    expect(card(abilities, 'Knight (N)')).toContain('May Warp: instead of moving, jump to any empty square (twice per game).');
    expect(card(abilities, 'Bishop (B)')).toContain('May Change shape: instead of moving, become a Rook or Knight (once per game).');
  });

  it('describe custom pieces, walls and triggers', () => {
    const def = derive({
      rules: ['royal-safety'],
      board: { modifiers: { wall: ['d5', 'e4'], trap: ['a1'] } },
      triggers: [
        { on: 'enterCell', if: { cellHas: 'trap' }, do: ['removePiece', { removeModifier: 'trap' }] },
      ],
      pieces: {
        rook: {
          move: [
            { type: 'steps', directions: 'orthogonal', distance: 'slide', jumpOver: ['wall'] },
            { type: 'anyEmpty' },
          ],
        },
        knight: { move: [{ type: 'leap', offsets: [[1, 3], [-1, 3], [1, -3], [-1, -3], [3, 1], [-3, 1], [3, -1], [-3, -1]] }] },
      },
    }).def;
    expect(card(def, 'Rook (R)')).toBe('Moves any number of squares orthogonally, jumping over walls. Jumps to any empty square. Worth 500.');
    expect(card(def, 'Knight (N)')).toContain('Leaps like a camel');
    expect(card(def, 'Board')).toBe('8×8 board. Walls on e4, d5. Trap cells on a1.');
    expect(card(def, 'Trap')).toBe('When a piece enters a cell with a trap: the piece is destroyed and the trap is removed.');
    for (const c of variantCards(def)) {
      expect(c.title.length).toBeGreaterThan(0);
      expect(c.text.endsWith('.')).toBe(true);
    }
  });
});

describe('thinVariant: save only the difference', () => {
  const identity = (def: VariantDef) => ({ id: def.id, name: def.name, description: def.description, version: def.version });
  const withoutIdentity = (def: VariantDef) => {
    const { id: _i, version: _v, name: _n, description: _d, extends: _e, basedOn: _b, ...rest } = def;
    return rest;
  };
  const base = chess().def;

  const variants: [string, VariantDef][] = [
    ['three-check', derive({ rules: ['royal-safety', 'castling', 'en-passant', 'threefold-repetition', { winOnChecks: 3 }] }).def],
    ['minefield', derive({ board: { modifiers: { mine: ['d4', 'e4', 'd5', 'e5'] } }, rules: ['royal-safety', 'mines'] }).def],
    ['abilities', derive({ pieces: { knight: { abilities: [{ id: 'warp', type: 'teleport', uses: 2 }] } } }).def],
    ['double move', derive({ turn: { movesPerTurn: 2, samePieceTwice: false } }).def],
    [
      'small board',
      derive({
        board: { files: 6, ranks: 6 },
        setup: { white: { rook: ['a1'], knight: ['b1', 'f1'], bishop: ['c1'], queen: ['d1'], king: ['e1'], pawn: ['a2..f2'] } },
      }).def,
    ],
  ];

  for (const [name, def] of variants) {
    it(`${name}: the thin form resolves to the same variant`, () => {
      const thin = thinVariant(base, def, identity(def));
      expect(thin.extends).toBe('classic');
      const again = compileVariant(thin, { resolve: () => CLASSIC }).def;
      expect(withoutIdentity(again)).toEqual(withoutIdentity(def));
    });
  }

  it('writes only what changed', () => {
    const def = derive({ rules: ['royal-safety', { winOnChecks: 3 }] }).def;
    const thin = thinVariant(base, def, identity(def));
    expect(Object.keys(thin).sort()).toEqual(['basedOn', 'extends', 'id', 'name', 'rules', 'specVersion', 'version']);
    expect(thin.rules).toEqual(['royal-safety', { winOnChecks: 3 }]);
    const knight = derive({ pieces: { knight: { abilities: [{ id: 'warp', type: 'teleport', uses: 2 }] } } }).def;
    expect(Object.keys(thinVariant(base, knight, identity(knight)).pieces as object)).toEqual(['knight']);
  });

  it('un-mirrors a side only when its placements really differ', () => {
    const sameCells = Object.fromEntries(
      Object.entries(base.setup.white!).map(([type, specs]) => [
        type,
        compactCells((specs as string[]).flatMap((spec) => expand(spec)).map((name) => flip(name))),
      ]),
    );
    const untouched = derive({ setup: { black: { mirror: null, ...sameCells } } }).def;
    expect(thinVariant(base, untouched, identity(untouched)).setup).toBeUndefined();

    const moved = derive({ setup: { black: { mirror: null, ...sameCells, king: ['d8'], queen: null } } }).def;
    const thin = thinVariant(base, moved, identity(moved));
    expect(thin.setup).toEqual({ black: { mirror: null, king: ['d8'], queen: null } });
  });

  it('keeps a mirror the author wrote', () => {
    const def = derive({
      setup: { white: { king: ['d1'], queen: ['e1'] } },
    }).def;
    const thin = thinVariant(base, def, identity(def));
    expect(thin.setup).toEqual({ white: { king: ['d1'], queen: ['e1'] } });
    expect(resolvedSetup(def, 'black').get('king')).toEqual(new Set(['d8']));
  });

  it('compacts cells into ranges', () => {
    expect(compactCells(['h2', 'a2', 'b2', 'c2', 'e1'])).toEqual(['e1', 'a2..c2', 'h2']);
    expect(compactCells(['a1', 'h1'])).toEqual(['a1', 'h1']);
  });
});

const expand = (spec: string): string[] => {
  const [from, to] = spec.split('..');
  if (!to) return [from!];
  const a = from!.charCodeAt(0) - 97;
  const n = Number(from!.slice(1));
  const b = to.charCodeAt(0) - 97;
  const m = Number(to.slice(1));
  const out: string[] = [];
  for (let rank = n; rank <= m; rank++) for (let file = a; file <= b; file++) out.push(`${String.fromCharCode(97 + file)}${rank}`);
  return out;
};
const flip = (name: string) => `${name[0]}${9 - Number(name.slice(1))}`;

describe('validateVariant', () => {
  /** What an editor knows: every shipped variant by id. */
  const SHIPPED: Record<string, unknown> = { classic: CLASSIC, mini: { ...CLASSIC, id: 'mini', name: 'Mini' } };
  const resolve = (id: string) => SHIPPED[id];

  it('accepts valid data and reports facts', () => {
    const result = validateVariant(CLASSIC);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
    expect(result.resolved?.id).toBe('classic');
    expect(result.facts).toMatchObject({ files: 8, ranks: 8, pieceTypes: 6, sideToMove: 'white', legalMoves: 20, resultAtStart: null });
    expect(result.cards?.length).toBeGreaterThan(10);
  });

  it('suggests the right name for a typo', () => {
    const rule = validateVariant({ ...CLASSIC, rules: ['royal-safty'] });
    expect(rule.ok).toBe(false);
    expect(rule.issues[0]).toMatchObject({ level: 'error', path: 'rules[0]', message: 'Unknown rule "royal-safty".', suggestion: 'Did you mean "royal-safety"?' });

    const key = validateVariant({ ...CLASSIC, rulesx: 1 });
    expect(key.issues[0]).toMatchObject({ level: 'error', suggestion: 'Did you mean "rules"?' });

    const object = validateVariant({ ...CLASSIC, rules: [{ winOnCheck: 3 }] });
    expect(object.issues[0]).toMatchObject({ message: 'Unknown rule "winOnCheck".', suggestion: 'Did you mean "winOnChecks"?' });
  });

  it('keeps lint notices separate from errors', () => {
    const result = validateVariant(
      { id: 't', name: 'T', extends: 'classic', turn: { movesPerTurn: 1, pass: 'always' }, rules: ['royal-safety'] },
      { resolve },
    );
    expect(result.ok).toBe(true);
    expect(result.issues.map((i) => i.level)).toEqual(['warning']);
    expect(result.issues[0]?.message).toContain('may never end');
  });

  it('flattens to a standalone definition', () => {
    const flat = flattenVariant({ id: 't', name: 'T', extends: 'classic', rules: ['royal-safety', { winOnChecks: 2 }] }, { resolve });
    expect('extends' in flat).toBe(false);
    expect(flat.pieces.pawn?.promote?.to).toEqual(['queen', 'rook', 'bishop', 'knight']);
    expect(validateVariant(flat).ok).toBe(true);
  });

  it('describes a valid variant for the play app', () => {
    const result = validateVariant({ ...CLASSIC, rules: ['royal-safety', { winOnChecks: 3 }] });
    expect(result.info).toMatchObject({
      id: 'classic',
      files: 8,
      sides: [{ id: 'white' }, { id: 'black' }],
      rules: ['royal-safety', 'win on 3 checks'],
    });
    expect(result.info?.cards).toEqual(result.cards);
    expect(validateVariant({ id: 'x' }).info).toBeNull();
  });

  it('says what is wrong in plain words', () => {
    const missing = validateVariant({ id: 'x', name: 'X', extends: 'classic', sides: undefined }, { resolve });
    expect(missing.issues[0]).toMatchObject({ level: 'error', path: 'sides', message: 'This part is missing.' });
    const wrong = validateVariant({ ...CLASSIC, turn: { movesPerTurn: 'two' } });
    expect(wrong.issues[0]).toMatchObject({ level: 'error', path: 'turn.movesPerTurn', message: 'This value is not valid here.' });
  });

  it('explains a variant that extends itself, and warns about a shipped id', () => {
    const own = validateVariant({ id: 'classic', name: 'Chess', extends: 'classic' }, { resolve });
    expect(own.issues).toEqual([{ level: 'error', path: 'extends', message: 'A variant cannot extend itself.' }]);

    const renamed = validateVariant({ ...CLASSIC, id: 'mini', extends: 'classic' }, { resolve });
    expect(renamed.ok).toBe(true);
    expect(renamed.issues).toEqual([
      { level: 'warning', path: 'id', message: '"mini" is the id of a shipped variant. A saved variant with this id is easy to mix up with it.' },
    ]);
  });
});

describe('rule presets', () => {
  const classicRules = chess().def.rules;

  it('every preset can be switched on with its default and compiles', () => {
    for (const preset of RULE_PRESETS) {
      const rules = setRule(classicRules.filter((rule) => rule !== preset.name && !(typeof rule !== 'string' && preset.name in rule)), preset, true);
      expect(validateVariant({ ...CLASSIC, rules }).ok, preset.name).toBe(true);
      expect(ruleEnabled(rules, preset.name)).toBe(true);
      expect(setRule(rules, preset, false).some((rule) => rule === preset.name || (typeof rule !== 'string' && preset.name in rule))).toBe(false);
    }
  });

  it('applies parameters along their paths', () => {
    const checks = RULE_PRESETS.find((p) => p.name === 'winOnChecks')!;
    const rules = setRule(classicRules, checks, true, { '': 5 });
    expect(rules).toContainEqual({ winOnChecks: 5 });
    expect(readParam(findRule(rules, 'winOnChecks')!, 'winOnChecks', checks.params[0]!)).toBe(5);

    const fifty = RULE_PRESETS.find((p) => p.name === 'fifty-move')!;
    const withFifty = setRule(classicRules, fifty, true, { plies: 60 });
    expect(withFifty.filter((r) => typeof r !== 'string' && 'fifty-move' in r)).toEqual([{ 'fifty-move': { plies: 60 } }]);
  });

  it('turn options have defaults that match the schema', () => {
    const turn = chess().def.turn;
    for (const param of TURN_PARAMS) expect(turnParamValue({ turn }, param)).toBe(param.default);
  });
});
