import { describe, expect, it } from 'vitest';
import { RULE_PRESETS, validateVariant } from '@chesslike/engine';
import { registry } from '@chesslike/variants';
import { cellName, identityOf, kingOfTheHillZone, ruleValues, withBoard, withIdentity, withRule, withRules, withTurn } from './form';

const classic = registry.get('classic')!.variant.def;
const preset = (name: string) => RULE_PRESETS.find((p) => p.name === name)!;

describe('form edits', () => {
  it('switch preset rules on with their parameters, and off', () => {
    const checks = preset('winOnChecks');
    const on = withRule(classic, checks, true, { '': 5 });
    expect(on.rules).toContainEqual({ winOnChecks: 5 });
    expect(ruleValues(on.rules, checks)).toEqual({ '': 5 });
    expect(withRule(on, checks, false).rules).toEqual(classic.rules);

    const hill = withRule(classic, preset('kingOfTheHill'), true, { '': { type: 'rectangle', from: 'd4', to: 'e5' } });
    expect(kingOfTheHillZone(hill.rules)).toEqual({ type: 'rectangle', from: 'd4', to: 'e5' });
    expect(kingOfTheHillZone(classic.rules)).toBeNull();
    expect(validateVariant(hill).ok).toBe(true);
  });

  it("show a rule's default values when it is written as a plain name, or is off", () => {
    const fifty = preset('fifty-move');
    expect(ruleValues(classic.rules, fifty)).toEqual({ plies: 100 });
    expect(ruleValues(classic.rules, preset('castling'))).toEqual({ rook: 'rook' });
    expect(ruleValues(classic.rules, preset('reserve-pool'))).toEqual({ forbidImmobileDrop: false });
    expect(ruleValues(withRules(classic, [{ 'fifty-move': { plies: 60 } }]).rules, fifty)).toEqual({ plies: 60 });
  });

  it('keep the current values of a rule when one of them changes', () => {
    const castling = preset('castling');
    const on = withRule(classic, castling, true);
    const values = ruleValues(on.rules, castling);
    expect(withRule(on, castling, true, { ...values, rook: 'knight' }).rules).toContainEqual({ castling: { rook: 'knight' } });
  });

  it('edit the identity, the board and the turn', () => {
    const whole = withTurn(withBoard(withIdentity(classic, { name: 'My chess', description: '' }), { files: 6, ranks: 6 }), 'movesPerTurn', 2);
    expect(identityOf(whole)).toEqual({ id: 'classic', name: 'My chess', description: '', version: whole.version });
    expect(whole).not.toHaveProperty('description');
    expect(whole.board).toMatchObject({ files: 6, ranks: 6 });
    expect(whole.turn.movesPerTurn).toBe(2);
  });

  it('read a cell name', () => {
    expect(cellName(' E4 ')).toBe('e4');
    expect(cellName('e0')).toBeNull();
    expect(cellName('4e')).toBeNull();
  });
});
