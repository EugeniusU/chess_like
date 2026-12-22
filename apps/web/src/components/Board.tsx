import { useEffect, useMemo, useRef } from 'react';
import type { Move, Piece, View } from '@chesslike/engine';
import {
  arrowBetween,
  cellName,
  displayOrder,
  displayPos,
  fileLabels,
  isDarkSquare,
  popoverPlacement,
  rankLabels,
  type Geometry,
} from '../boardGeometry';
import { cssVars } from '../css';
import { describeMove, moveCells, optionLabel, type BoardSelection } from '../interaction';
import { describePiece, type VariantIndex } from '../variantInfo';
import { Token, pieceToken, tokenSpec } from './Token';

interface BoardProps {
  view: View;
  index: VariantIndex;
  geometry: Geometry;
  selection: BoardSelection;
  hint: Move | null;
  /** Whether the human may move now; pieces and targets only respond then. */
  humanTurn: boolean;
  /** Whether a choice between several moves is open. Board clicks then only close it. */
  choosing: boolean;
  onCellClick(cell: number): void;
  /** Plays a move picked from a menu (promotion, transform). */
  onPlay(move: Move): void;
}

interface CellState {
  wall: boolean;
  selected: boolean;
  /** undefined: not a target; true: a capture ends here. */
  target: boolean | undefined;
  check: boolean;
}

function cellLabel(index: VariantIndex, name: string, piece: Piece | null, mine: boolean, state: CellState): string {
  const what = state.wall ? 'wall' : piece === null ? 'empty' : describePiece(index, piece);
  const parts = [`${name}: ${what}`];
  if (mine) parts.push('mine');
  if (state.selected) parts.push('selected');
  else if (state.target !== undefined) parts.push(state.target ? 'capture here' : 'legal target');
  if (state.check) parts.push('in check');
  return parts.join(', ');
}

export function Board({ view, index, geometry, selection, hint, humanTurn, choosing, onCellClick, onPlay }: BoardProps) {
  const { files, ranks } = geometry;
  const { position } = view;
  const sideToMove = position.sideToMove;

  const order = useMemo(() => displayOrder(geometry), [geometry]);
  const last = useMemo(() => moveCells(position.lastMove), [position.lastMove]);
  const hintCells = useMemo(() => moveCells(hint), [hint]);
  const checks = useMemo(() => new Set(view.checkCells), [view.checkCells]);
  const lastFrom = new Set(last.from);
  const lastTo = new Set(last.to);
  const hintFrom = new Set(hintCells.from);
  const hintTo = new Set(hintCells.to);

  // A hint is an arrow when it goes from cell to cell; otherwise (a drop, a transform) the
  // cells it names are highlighted instead.
  const [hintFromCell, hintToCell] = [hintCells.from[0], hintCells.to[0]];
  const arrow =
    hintFromCell !== undefined && hintToCell !== undefined ? arrowBetween(geometry, hintFromCell, hintToCell) : null;

  // The popover over the board: the open choice, or else the selected piece's ability menu.
  const menu =
    selection.chooser !== null
      ? { kind: 'choose' as const, cell: selection.chooser.cell, moves: selection.chooser.moves }
      : selection.selected !== null && selection.transforms.length > 0
        ? { kind: 'transforms' as const, cell: selection.selected, moves: selection.transforms }
        : null;
  const placement = menu === null ? null : popoverPlacement(geometry, menu.cell);
  const mover = selection.selected === null ? null : (position.cells[selection.selected] ?? null);
  const menuTitle =
    menu === null
      ? null
      : menu.kind === 'transforms'
        ? 'Use an ability'
        : menu.moves.every((move) => move.kind === 'move' && move.promotion !== undefined)
          ? 'Promote to'
          : 'Choose a move';

  // Focus the first option when a popover opens; when it closes, keyboard users go back to
  // its cell. Keyed on primitives so the effect only runs when the popover really changes.
  const popoverRef = useRef<HTMLDivElement>(null);
  const menuKind = menu?.kind ?? null;
  const menuCell = menu?.cell ?? null;
  useEffect(() => {
    if (menuCell === null) return;
    popoverRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      document.querySelector<HTMLButtonElement>(`[data-cell="${menuCell}"]`)?.focus();
    };
  }, [menuKind, menuCell]);

  return (
    <div className="board" style={cssVars({ '--files': files, '--ranks': ranks })}>
      <div className="ranks" aria-hidden="true" style={{ gridTemplateRows: `repeat(${ranks}, var(--cell))` }}>
        {rankLabels(geometry).map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>

      <div
        className="cells"
        role="group"
        aria-label="Board"
        style={{
          gridTemplateColumns: `repeat(${files}, var(--cell))`,
          gridTemplateRows: `repeat(${ranks}, var(--cell))`,
        }}
      >
        {order.map((cell) => {
          const piece = position.cells[cell] ?? null;
          const wall = index.walls.has(cell);
          const mine = position.mods?.[cell]?.includes('mine') === true;
          const selected = selection.selected === cell;
          const target = selection.targets.get(cell);
          const check = checks.has(cell);
          const selectable = humanTurn && !wall && piece !== null && piece.side === sideToMove;
          const actionable = humanTurn && !choosing && (selectable || target !== undefined);

          const className = ['cell'];
          if (isDarkSquare(geometry, cell)) className.push('dark');
          if (wall) className.push('wall');
          if (lastFrom.has(cell)) className.push('last-from');
          if (lastTo.has(cell)) className.push('last-to');
          if (check) className.push('check');
          if (arrow === null && (hintFrom.has(cell) || hintTo.has(cell))) className.push('hint-cell');
          if (selected) className.push('selected');
          if (target === true) className.push('capture-target');
          else if (target === false) className.push('target');
          if (actionable) className.push('actionable');

          const label = cellLabel(index, cellName(geometry, cell), piece, mine, { wall, selected, target, check });
          return (
            <button
              key={cell}
              type="button"
              data-cell={cell}
              className={className.join(' ')}
              disabled={wall}
              tabIndex={actionable ? 0 : -1}
              aria-pressed={selected || undefined}
              aria-label={label}
              title={label}
              onClick={() => onCellClick(cell)}
            >
              {target !== undefined && <span className={target ? 'marker ring' : 'marker dot'} aria-hidden="true" />}
              {piece !== null && !wall && <Token spec={pieceToken(index, piece)} />}
              {mine && <span className="mine" aria-hidden="true" />}
            </button>
          );
        })}

        {arrow !== null && (
          <svg className="hint-arrow" viewBox={`0 0 ${files} ${ranks}`} aria-hidden="true">
            <line className="hint-shaft" x1={arrow.shaft.x1} y1={arrow.shaft.y1} x2={arrow.shaft.x2} y2={arrow.shaft.y2} />
            <polygon className="hint-head" points={arrow.head} />
          </svg>
        )}

        {menu !== null && placement !== null && (
          <div
            ref={popoverRef}
            className={`popover popover-${placement.vertical} popover-${placement.horizontal}`}
            style={cssVars({
              '--col': displayPos(geometry, menu.cell).col,
              '--row': displayPos(geometry, menu.cell).row,
            })}
            role="group"
            aria-label={menuTitle ?? 'Choose a move'}
          >
            {menuTitle !== null && <div className="popover-title">{menuTitle}</div>}
            {menu.moves.map((move, i) => {
              // Promotion and transform options show the piece they turn into.
              const resultType = move.kind === 'move' ? move.promotion : move.kind === 'ability' ? move.choice : undefined;
              const label = optionLabel(index, geometry, position, move);
              return (
                <button
                  key={i}
                  type="button"
                  className="popover-option"
                  aria-label={label}
                  title={describeMove(index, geometry, position, move)}
                  onClick={() => onPlay(move)}
                >
                  {resultType !== undefined && mover !== null && (
                    <span aria-hidden="true">
                      <Token spec={tokenSpec(index, resultType, mover.side)} />
                    </span>
                  )}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="files" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${files}, var(--cell))` }}>
        {fileLabels(geometry).map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
    </div>
  );
}
