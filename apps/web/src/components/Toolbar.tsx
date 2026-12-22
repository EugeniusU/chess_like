interface ToolbarProps {
  variantName: string | null;
  flipped: boolean;
  canUndo: boolean;
  canHint: boolean;
  onNewGame(): void;
  onUndo(): void;
  onHint(): void;
  onFlip(): void;
}

export function Toolbar({ variantName, flipped, canUndo, canHint, onNewGame, onUndo, onHint, onFlip }: ToolbarProps) {
  return (
    <header className="toolbar">
      <span className="app-title">chess_like</span>
      <span className="toolbar-variant">{variantName ?? 'No game in progress'}</span>
      <button type="button" className="button" onClick={onNewGame}>
        New game
      </button>
      <button type="button" className="button" onClick={onUndo} disabled={!canUndo} title="Take back your previous move">
        Undo
      </button>
      <button type="button" className="button" onClick={onHint} disabled={!canHint} title="Ask the AI for a move">
        Hint
      </button>
      <button type="button" className="button" onClick={onFlip} aria-pressed={flipped} title="Turn the board round">
        Flip board
      </button>
    </header>
  );
}
