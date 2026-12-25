import { describe, expect, it } from 'vitest';
import { VariantError, compileVariant, lintVariant } from './index';
import { expandCellRange, parseCell } from './cells';
import { CLASSIC, chess, derive, idx } from './testing';

const base = () => JSON.parse(JSON.stringify(CLASSIC)) as Record<string, unknown>;

function errorMessages(raw: unknown): string {
  try {
    compileVariant(raw, { resolve: () => CLASSIC });
    return '';
  } catch (error) {
    if (!(error instanceof VariantError)) throw error;
    return error.issues.map((i) => `${i.path ?? ''}: ${i.message}`).join('\n');
  }
}

describe('cells and ranges', () => {
  it('parses and names cells', () => {
    expect(parseCell('a1')).toEqual({ file: 0, rank: 0 });
    expect(parseCell('h8')).toEqual({ file: 7, rank: 7 });
    expect(parseCell('i9')).toEqual({ file: 8, rank: 8 });
    expect(parseCell('e0')).toBeNull();
  });

  it('expands a range to its rectangle', () => {
    const cells = expandCellRange('a2..h3');
    expect(cells).toHaveLength(16);
    expect(cells[0]).toBe('a2');
    expect(cells[7]).toBe('h2');
    expect(cells[8]).toBe('a3');
    expect(expandCellRange('e4')).toEqual(['e4']);
    expect(expandCellRange('nonsense')).toEqual([]);
  });
});

describe('schema', () => {
  it('compiles the classic variant and fills defaults', () => {
    const v = chess();
    expect(v.id).toBe('classic');
    expect(v.turn).toEqual({ movesPerTurn: 1, pass: 'never', samePieceTwice: true });
    expect(v.files).toBe(8);
    expect(v.cellNames).toHaveLength(64);
    expect(v.cellNames[63]).toBe('h8');
    expect(v.warnings).toEqual([]);
  });

  it('rejects unknown keys so that typos are caught', () => {
    const raw = base();
    raw.rulesx = [];
    expect(errorMessages(raw)).toMatch(/rulesx/);
    expect(errorMessages({ ...base(), rules: ['royal-safty'] })).toMatch(/rules/);
    expect(errorMessages({ ...base(), pieces: { ...((base().pieces) as object), pawn: { move: [{ type: 'steps', directions: 'forward', capture: 'none' }] } } })).toMatch(/capture/);
  });

  it('rejects structural mistakes with a path', () => {
    const small = base();
    small.board = { files: 4, ranks: 4 };
    expect(errorMessages(small)).toMatch(/setup\.white\.rook\[1\]: "h1" is not on the 4×4 board/);
    const twice = base();
    twice.setup = { ...((twice.setup) as object), white: { king: ['e1'], queen: ['e1'] } };
    expect(errorMessages(twice)).toMatch(/e1 is used twice/);
    const unknown = base();
    (unknown as { rules: unknown }).rules = ['royal-safety', { winOnCheck: 3 }];
    expect(errorMessages(unknown)).toMatch(/rules/);
    const badPiece = base();
    badPiece.setup = { white: { dragon: ['e1'] }, black: { mirror: 'white' } };
    expect(errorMessages(badPiece)).toMatch(/Unknown piece type "dragon"/);
  });

  it('requires the parts a variant needs', () => {
    expect(errorMessages({ id: 'x', name: 'X', sides: CLASSIC.sides })).toMatch(/Missing "board"/);
    expect(() => compileVariant({ id: 'x', name: 'X', extends: 'classic' })).toThrow(/no resolver/);
    expect(() => compileVariant({ id: 'x', name: 'X', extends: 'nope' }, { resolve: () => undefined })).toThrow(/unknown variant "nope"/);
  });

  it('detects circular extends', () => {
    const a = { id: 'a', name: 'A', extends: 'b' };
    const b = { id: 'b', name: 'B', extends: 'a' };
    expect(() => compileVariant(a, { resolve: (id) => (id === 'b' ? b : a) })).toThrow(/Circular/);
  });
});

describe('extends', () => {
  it('inherits everything and overrides only what it states', () => {
    const v = derive({ description: 'just one more rule', rules: ['royal-safety', { winOnChecks: 3 }] });
    expect(v.id).toBe('test');
    expect(v.def.pieces.pawn?.promote?.to).toEqual(['queen', 'rook', 'bishop', 'knight']);
    expect(v.def.rules).toEqual(['royal-safety', { winOnChecks: 3 }]);
    expect(v.name).toBe('Test variant');
  });

  it('takes its identity from itself, never from its base', () => {
    const v = derive({ name: 'Child', author: 'Someone' });
    expect(v.def.description).toBeUndefined();
    expect(v.def.author).toBe('Someone');
    expect(v.def.basedOn).toBeUndefined();

    const base = { ...CLASSIC, id: 'parent', name: 'Parent', description: 'Of the parent', basedOn: { id: 'classic', version: '1.0.0' } };
    const child = compileVariant({ id: 'child', name: 'Child', extends: 'parent' }, { resolve: () => base });
    expect(child.def.description).toBeUndefined();
    expect(child.def.basedOn).toBeUndefined();
  });

  it('removes an inherited key with null', () => {
    const v = derive({ setup: { black: { mirror: null, rook: ['a8', 'h8'], king: ['e8'] } } });
    expect(v.def.setup.black?.mirror).toBeUndefined();
    expect(v.setup.filter((s) => s.side === 'black')).toHaveLength(3);
  });

  it('merges piece definitions field by field', () => {
    const v = derive({ pieces: { knight: { abilities: [{ id: 'warp', type: 'teleport', uses: 2 }] } } });
    const knight = v.pieces.get('knight')!;
    expect(knight.abilities[0]).toMatchObject({ id: 'warp', uses: 2 });
    expect(knight.patterns[0][0]?.type).toBe('leap');
    expect(knight.symbol).toBe('N');
  });

  it('mirror follows the latest setup of the other side', () => {
    const v = chess();
    expect(v.setup.some((s) => s.side === 'black' && s.type === 'king' && s.cell === idx(v, 'e8'))).toBe(true);
    const moved = derive({ setup: { white: { king: ['d1'], queen: ['e1'] } } });
    expect(moved.setup.some((s) => s.side === 'black' && s.type === 'king' && s.cell === idx(moved, 'd8'))).toBe(true);
    expect(moved.setup.some((s) => s.side === 'black' && s.type === 'queen' && s.cell === idx(moved, 'e8'))).toBe(true);
  });
});

describe('lint', () => {
  const messages = (v: ReturnType<typeof derive>) =>
    lintVariant(v).map((i) => `${i.level}: ${i.path}: ${i.message}`);

  it('classic chess is clean', () => {
    expect(messages(chess())).toEqual([]);
  });

  it('warns about a side without a royal', () => {
    const v = derive({ setup: { white: { king: ['e1'], pawn: ['a2..h2'] }, black: { mirror: null, rook: ['a8', 'h8'], pawn: ['a7..h7'] } } });
    expect(messages(v).join('\n')).toMatch(/"Black" has no royal/);
  });

  it('warns when castling can never happen', () => {
    const v = derive({ setup: { white: { king: ['e1'], rook: ['c1'], bishop: null } } });
    const text = messages(v).join('\n');
    expect(text).toMatch(/never possible for "White"/);
    expect(text).toMatch(/never possible for "Black"/);
  });

  it('warns about games that may never end and unused pieces', () => {
    const v = derive({
      rules: ['royal-safety'],
      turn: { pass: 'always' },
      pieces: { dragon: { move: [{ type: 'leap', offsets: [[3, 1]] }] } },
    });
    const text = messages(v).join('\n');
    expect(text).toMatch(/may never end/);
    expect(text).toMatch(/"dragon".*never on the board|pieces\.dragon/);
  });

  it('warns about duplicate symbols and mines under pieces', () => {
    const v = derive({ pieces: { knight: { symbol: 'K' } }, board: { modifiers: { mine: ['e2'] } }, rules: ['royal-safety', 'mines'] });
    const text = messages(v).join('\n');
    expect(text).toMatch(/share the symbol "K"/);
    expect(text).toMatch(/mine starts under a piece/);
  });
});
