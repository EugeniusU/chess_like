import { useEffect, useMemo, useRef } from 'react';
import type { HistoryEntry } from '@chesslike/engine';
import { groupHistory } from '../gameText';
import { sideClassName, sideName, type VariantIndex } from '../variantInfo';

interface MoveListProps {
  history: readonly HistoryEntry[];
  index: VariantIndex;
}

export function MoveList({ history, index }: MoveListProps) {
  const listRef = useRef<HTMLOListElement>(null);
  const firstSide = index.variant.turnOrder[0];
  const movesPerTurn = index.variant.turn.movesPerTurn;
  const rows = useMemo(() => groupHistory(history, firstSide, movesPerTurn), [history, firstSide, movesPerTurn]);
  const lastPly = history[history.length - 1]?.ply;

  // Keep the newest move in view.
  useEffect(() => {
    const list = listRef.current;
    if (list !== null) list.scrollTop = list.scrollHeight;
  }, [history.length]);

  if (rows.length === 0) return <p className="moves-empty">No moves yet.</p>;

  return (
    <ol className="moves" ref={listRef} aria-label="Moves">
      {rows.map((row) => (
        <li key={row.number} className="move-row">
          <span className="move-number">{row.number}.</span>
          {row.turns.map((turn) => (
            <span key={turn.entries[0]?.ply} className={`turn ${sideClassName(index.sides.get(turn.side)?.index ?? 0)}`}>
              {turn.entries.map((entry) => (
                <span
                  key={entry.ply}
                  className={`move${entry.ply === lastPly ? ' current' : ''}`}
                  title={`${sideName(index, entry.side)}: ${entry.notation}`}
                >
                  {entry.notation}
                </span>
              ))}
            </span>
          ))}
        </li>
      ))}
    </ol>
  );
}
