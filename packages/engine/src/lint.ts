/** Cross-field checks that need a compiled variant. Errors block nothing here; warnings inform. */
import type { CompiledVariant, Issue } from './compile';

export function lintVariant(v: CompiledVariant): Issue[] {
  const issues: Issue[] = [...v.warnings];
  const warn = (path: string, message: string) => issues.push({ level: 'warning', path, message });

  if (v.rule.royalSafety) {
    for (const side of v.sides) {
      if (v.initialRoyals[side.id] === 0) {
        warn('setup', `Side "${side.name}" has no royal piece, so it can never be checkmated.`);
      }
    }
  }

  const bySymbol = new Map<string, string[]>();
  for (const p of v.pieces.values()) {
    bySymbol.set(p.symbol, [...(bySymbol.get(p.symbol) ?? []), p.id]);
  }
  for (const [symbol, ids] of bySymbol) {
    if (ids.length > 1) {
      warn('pieces', `Pieces ${ids.join(', ')} share the symbol "${symbol}"; FEN cannot describe them.`);
    }
  }

  if (v.rule.castling) {
    for (const side of v.sides) {
      const king = v.setup.find((s) => s.side === side.id && v.royalTypes.has(s.type));
      const kingRank = king ? Math.floor(king.cell / v.files) : -1;
      const kingFile = king ? king.cell % v.files : -1;
      const possible = v.setup.some(
        (s) =>
          s.side === side.id &&
          s.type === v.rule.castling!.rook &&
          Math.floor(s.cell / v.files) === kingRank &&
          Math.abs((s.cell % v.files) - kingFile) >= 3,
      );
      if (!possible) {
        warn(
          'rules',
          `Castling is never possible for "${side.name}": no royal and rook start on the same rank, three or more files apart.`,
        );
      }
    }
  }

  if (v.turn.pass === 'always' && v.rule.fiftyMove === null && !v.rule.threefold) {
    warn('turn', 'Passing is always allowed and no rule ends a game by moves; games may never end.');
  }

  const used = new Set<string>();
  for (const s of v.setup) used.add(s.type);
  for (const p of v.pieces.values()) {
    for (const t of p.promoteTo) used.add(t);
    for (const a of p.abilities) for (const t of a.into) used.add(t);
  }
  for (const p of v.pieces.values()) {
    if (!used.has(p.id)) warn(`pieces.${p.id}`, 'This piece type is never on the board.');
  }

  if (v.initialMods) {
    for (const s of v.setup) {
      if (v.initialMods[s.cell]?.includes('mine')) {
        warn('setup', `A mine starts under a piece at ${v.cellNames[s.cell]}.`);
      }
    }
  }

  for (const t of v.triggers) {
    if (!(t.if.cellHas in v.def.board.modifiers)) {
      warn('triggers', `No cell has the modifier "${t.if.cellHas}".`);
    }
  }

  return issues;
}
