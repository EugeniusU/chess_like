import { useMemo, useState } from 'react';
import type { Move, View } from '@chesslike/engine';
import type { Geometry } from '../boardGeometry';
import { RuleCards } from '../editor/RuleCards';
import { groupCaptured, resultText, statusText, type CapturedPiece } from '../gameText';
import { describeMove, dropCounts, passMove } from '../interaction';
import type { SeatSpec } from '../protocol';
import { seatLabel } from '../seats';
import { handEntries, pieceName, sideClassName, type VariantIndex } from '../variantInfo';
import { MoveList } from './MoveList';
import { Token, tokenSpec } from './Token';

interface SidePanelProps {
  view: View;
  index: VariantIndex;
  geometry: Geometry;
  seats: Record<string, SeatSpec>;
  thinking: readonly string[];
  /** Whether the human may move now. */
  humanTurn: boolean;
  /** The piece type picked from the hand, while in drop mode. */
  dropPiece: string | null;
  hint: Move | null;
  captured: readonly CapturedPiece[];
  onHandClick(piece: string): void;
  onPass(): void;
  onNewGame(): void;
  /** Opens this game's variant in the editor, as a new variant. */
  onCreateVariant(): Promise<void>;
}

export function SidePanel({
  view,
  index,
  geometry,
  seats,
  thinking,
  humanTurn,
  dropPiece,
  hint,
  captured,
  onHandClick,
  onPass,
  onNewGame,
  onCreateVariant,
}: SidePanelProps) {
  const { variant, position, result } = view;
  const { sides } = variant;
  const sideToMove = position.sideToMove;
  const movesPerTurn = variant.turn.movesPerTurn;

  // The editor asks the engine where the game came from, which takes a moment: until it answers, a
  // second click would ask twice.
  const [creating, setCreating] = useState(false);
  const handleCreateVariant = () => {
    setCreating(true);
    void onCreateVariant().finally(() => setCreating(false));
  };

  const dropCount = useMemo(() => dropCounts(view.legalMoves), [view.legalMoves]);
  const capturedBy = useMemo(() => groupCaptured(captured), [captured]);
  const canPass = result === null && passMove(view.legalMoves) !== null;
  // Check counters only matter in variants that count checks.
  const showChecks = Object.values(position.checks).some((count) => count > 0);
  // A hint that is not an arrow (a pass, a transform) is written out instead.
  const hintText =
    hint !== null && (hint.kind === 'pass' || (hint.kind === 'ability' && hint.to === undefined))
      ? describeMove(index, geometry, position, hint)
      : null;

  return (
    <aside className="side-panel" aria-label="Game information">
      <div className="panel-scroll">
        <section className="variant">
          <h2 className="variant-title">
            {variant.name}
            <span className="size">
              {variant.files}×{variant.ranks}
            </span>
          </h2>
          {variant.description !== null && <p className="variant-description">{variant.description}</p>}
          <button
            type="button"
            className="link-button"
            onClick={handleCreateVariant}
            disabled={creating}
            title="Open this game's rules in the variant editor as a starting point"
          >
            Create a variant from this one
          </button>
          <details className="rules">
            <summary>Rules</summary>
            <RuleCards cards={variant.cards} />
          </details>
        </section>

        <section className="sides" aria-label="Sides">
          <p className="status" aria-live="polite">
            {statusText(view, index, thinking)}
          </p>
          <ul className="side-list">
            {sides.map((side, sideIndex) => {
              const toMove = result === null && side.id === sideToMove;
              const thinkingNow = thinking.includes(side.id);
              const inCheckNow = toMove && view.inCheck;
              const checksGiven = position.checks[side.id] ?? 0;
              const hand = handEntries(position.hands, index, side.id);
              const taken = capturedBy.get(side.id) ?? [];
              const chips =
                thinkingNow || toMove || inCheckNow || (showChecks && checksGiven > 0) ? (
                  <div className="side-chips">
                    {thinkingNow ? (
                      <span className="chip chip-thinking">thinking…</span>
                    ) : toMove ? (
                      <span className="chip chip-accent">to move</span>
                    ) : null}
                    {toMove && movesPerTurn > 1 && (
                      <span className="chip">
                        {position.movesLeft} {position.movesLeft === 1 ? 'move' : 'moves'} left
                      </span>
                    )}
                    {inCheckNow && <span className="chip chip-danger">Check!</span>}
                    {showChecks && checksGiven > 0 && <span className="chip">Checks: {checksGiven}</span>}
                  </div>
                ) : null;

              return (
                <li key={side.id} className={`side${toMove ? ' to-move' : ''}`}>
                  <div className="side-row">
                    <span className={`swatch ${sideClassName(sideIndex)}`} aria-hidden="true" />
                    <span className="side-name">{side.name}</span>
                    <span className="side-seat">{seatLabel(seats[side.id])}</span>
                  </div>
                  {chips}
                  {hand.length > 0 && (
                    <div className="hand" role="group" aria-label={`Pieces in ${side.name}'s hand`}>
                      {hand.map(({ type, count }) => {
                        const canDrop = humanTurn && toMove && (dropCount.get(type) ?? 0) > 0;
                        const active = dropPiece === type;
                        const name = pieceName(index, type);
                        return (
                          <button
                            key={type}
                            type="button"
                            className={`hand-piece${active ? ' active' : ''}`}
                            aria-pressed={active}
                            aria-label={canDrop ? `Drop ${name} (${count} in hand)` : `${name} (${count} in hand)`}
                            title={canDrop ? `Drop a ${name}` : name}
                            disabled={!canDrop}
                            onClick={() => onHandClick(type)}
                          >
                            <Token spec={tokenSpec(index, type, side.id)} />
                            <span className="count" aria-hidden="true">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {taken.length > 0 && (
                    <div className="captured" role="group" aria-label={`Pieces ${side.name} has captured`}>
                      {taken.map((group) => (
                        <span key={group.type} className="captured-piece" title={`${group.count} × ${pieceName(index, group.type)}`}>
                          <Token spec={tokenSpec(index, group.type, group.side)} />
                          {group.count > 1 && (
                            <span className="count" aria-hidden="true">
                              {group.count}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {canPass && (
            <button type="button" className="button pass-button" onClick={onPass} disabled={!humanTurn} title="Give up the rest of the turn">
              Pass
            </button>
          )}
        </section>

        {hintText !== null && (
          <p className="hint-text">
            <span className="hint-label">Hint</span> {hintText}
          </p>
        )}
      </div>

      {result !== null && (
        <div className="result" role="status">
          <span>{resultText(index, result)}</span>
          <button type="button" className="button result-new" onClick={onNewGame}>
            New game
          </button>
        </div>
      )}

      <MoveList history={view.history} index={index} />
    </aside>
  );
}
