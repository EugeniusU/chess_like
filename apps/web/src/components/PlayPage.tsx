import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Move } from '@chesslike/engine';
import type { Geometry } from '../boardGeometry';
import { startGame, type GameSource } from '../editor/engine';
import { openGameInEditor } from '../editor/openInEditor';
import { useGameSeats } from '../gameSeats';
import {
  NO_INTERACTION,
  candidatesFor,
  dropTargetsFor,
  interactionFor,
  passMove,
  selectionFor,
  type Interaction,
} from '../interaction';
import type { SeatSpec } from '../protocol';
import type { EngineApi } from '../useEngine';
import { useCaptured } from '../useCaptured';
import { indexVariant } from '../variantInfo';
import { Board } from './Board';
import { NewGameDialog } from './NewGameDialog';
import { SidePanel } from './SidePanel';
import { Toolbar } from './Toolbar';

interface PlayPageProps {
  engine: EngineApi;
  /** False while another page is shown. The page then closes its dialog: a hidden one would still block the page. */
  active: boolean;
}

export function PlayPage({ engine, active }: PlayPageProps) {
  const { view, variants, thinking, hint } = engine;
  const { move: sendMove, undo, requestHint, clearHint } = engine;

  // Any page can start a game (the editor, a share link), so the seats live outside this component.
  const seats = useGameSeats();
  const [interaction, setInteraction] = useState<Interaction>(NO_INTERACTION);
  const [flipped, setFlipped] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    if (active) document.title = 'chess_like';
    // Left through a link inside the dialog (Edit, the editor link): the route closed it, not
    // the user, so it must not pop up again when the page comes back.
    else setDialogOpen(false);
  }, [active]);

  const index = useMemo(() => (view === null ? null : indexVariant(view.variant)), [view]);
  const geometry = useMemo<Geometry | null>(
    () => (view === null ? null : { files: view.variant.files, ranks: view.variant.ranks, flipped }),
    [view, flipped],
  );
  // Any other view than the one an interaction was made in drops it.
  const activeInteraction = useMemo(() => interactionFor(interaction, view), [interaction, view]);
  const selection = useMemo(() => (view === null ? null : selectionFor(view, activeInteraction)), [view, activeInteraction]);
  const captured = useCaptured(view);

  // Until the first game starts there is nothing to show behind the dialog, so it stays open.
  const noGame = view === null;
  const sideToMove = view?.position.sideToMove;
  const humanTurn =
    view !== null &&
    view.result === null &&
    thinking.length === 0 &&
    sideToMove !== undefined &&
    seats[sideToMove]?.kind === 'human';
  const canUndo = view !== null && view.history.length > 0 && thinking.length === 0;
  const canHint = humanTurn;

  // Between sending a move and the Worker's answer (a view, or an error) the board ignores
  // input: a second click on the same target would otherwise send the same move twice.
  const awaitingAnswer = useRef(false);
  useEffect(() => {
    awaitingAnswer.current = false;
  }, [view, engine.error]);
  const play = (move: Move) => {
    if (awaitingAnswer.current) return;
    awaitingAnswer.current = true;
    sendMove(move);
  };
  /** Read when an event fires, not when the component renders: the flag changes without a render. */
  const mayAct = () => view !== null && humanTurn && !awaitingAnswer.current;

  const clear = () => setInteraction(NO_INTERACTION);

  const handleStart = (source: GameSource, nextSeats: Record<string, SeatSpec>) => {
    startGame(source, nextSeats);
    setDialogOpen(false);
  };

  const handleCreateVariant = async () => {
    if (view === null) return;
    await openGameInEditor(view.variant);
  };

  const handleCellClick = (cell: number) => {
    if (!mayAct() || view === null) return;
    if (activeInteraction.kind === 'choose') {
      // A click outside the popover closes it.
      clear();
      return;
    }
    if (activeInteraction.kind === 'hand') {
      const drop = dropTargetsFor(view.legalMoves, activeInteraction.piece).get(cell);
      if (drop !== undefined) play(drop);
      clear();
      return;
    }
    if (activeInteraction.kind === 'piece') {
      if (cell === activeInteraction.cell) {
        clear();
        return;
      }
      const moves = candidatesFor(view.legalMoves, activeInteraction.cell).toMoves.get(cell);
      if (moves !== undefined && moves.length > 0) {
        const [first] = moves;
        if (moves.length === 1 && first !== undefined) play(first);
        else if (first !== undefined && first.kind !== 'drop' && first.kind !== 'pass') {
          setInteraction({ kind: 'choose', view, from: first.from, cell, moves });
        }
        return;
      }
    }
    // Any other click selects another piece of the side to move, or deselects.
    const piece = view.position.cells[cell] ?? null;
    if (piece !== null && piece.side === view.position.sideToMove) {
      clearHint();
      setInteraction({ kind: 'piece', view, cell });
    } else {
      clear();
    }
  };

  const handleHandClick = (piece: string) => {
    if (!mayAct() || view === null) return;
    clearHint();
    setInteraction(activeInteraction.kind === 'hand' && activeInteraction.piece === piece ? NO_INTERACTION : { kind: 'hand', view, piece });
  };

  const handlePass = () => {
    if (!mayAct() || view === null) return;
    const pass = passMove(view.legalMoves);
    if (pass !== null) play(pass);
  };

  const handleUndo = () => {
    if (view !== null && canUndo) undo();
  };

  // Escape drops the selection and closes any menu.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInteraction(NO_INTERACTION);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const flip = useCallback(() => setFlipped((value) => !value), []);
  const openDialog = useCallback(() => setDialogOpen(true), []);

  return (
    <>
      <Toolbar
        variantName={view?.variant.name ?? null}
        flipped={flipped}
        canUndo={canUndo}
        canHint={canHint}
        onNewGame={openDialog}
        onUndo={handleUndo}
        onHint={requestHint}
        onFlip={flip}
      />

      <main className="layout">
        <section className="board-area" aria-label="Board">
          {view !== null && index !== null && geometry !== null && selection !== null ? (
            <Board
              view={view}
              index={index}
              geometry={geometry}
              selection={selection}
              hint={hint}
              humanTurn={humanTurn}
              choosing={activeInteraction.kind === 'choose'}
              onCellClick={handleCellClick}
              onPlay={play}
            />
          ) : (
            <p className="placeholder">Start a game to see the board.</p>
          )}
        </section>

        {view !== null && index !== null && geometry !== null ? (
          <SidePanel
            view={view}
            index={index}
            geometry={geometry}
            seats={seats}
            thinking={thinking}
            humanTurn={humanTurn}
            dropPiece={selection?.dropPiece ?? null}
            hint={hint}
            captured={captured}
            onHandClick={handleHandClick}
            onPass={handlePass}
            onNewGame={openDialog}
            onCreateVariant={handleCreateVariant}
          />
        ) : (
          <aside className="side-panel side-panel-empty" aria-hidden="true" />
        )}
      </main>

      <NewGameDialog
        open={active && (noGame || dialogOpen)}
        closable={!noGame}
        variants={variants}
        currentVariantId={view?.variant.id ?? null}
        currentSeats={seats}
        onStart={handleStart}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
}
