import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { VariantInfo } from '@chesslike/engine';
import type { SeatSpec } from '../protocol';
import {
  DEPTH_OPTIONS,
  SEAT_KINDS,
  TIME_OPTIONS,
  defaultDraft,
  seatDraft,
  seatLabel,
  seatSpec,
  type SeatDraft,
} from '../seats';
import { sideClassName, type SideInfo } from '../variantInfo';

interface DialogProps {
  /** The title at the top of the dialog. */
  title: string;
  /** False while there is no game, as on first load: the dialog can then not be dismissed. */
  closable?: boolean;
  /** An extra class, for a dialog that is narrower than the default one. */
  className?: string;
  onClose(): void;
  children: ReactNode;
}

/**
 * A native modal dialog: focus stays inside, Escape asks to close, the rest of the page is inert.
 * It opens when it is rendered and closes when it is unmounted. Because a hidden modal dialog
 * still blocks the page, it must not be rendered inside a part of the page that is hidden.
 */
export function Dialog({ title, closable = true, className, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className={className === undefined ? 'dialog' : `dialog ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (closable) onClose();
      }}
    >
      <h2 id={titleId} className="dialog-title">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

/** One side of the variant and the seat currently chosen for it. */
interface SeatRow {
  side: SideInfo;
  draft: SeatDraft;
}

interface SeatSetupProps {
  sides: VariantInfo['sides'];
  /** The seats of the game in progress: what every row starts from. */
  currentSeats: Record<string, SeatSpec>;
  /** A heading above the rows, such as "Who plays Chess?". */
  title?: string;
  /** When given, a Cancel button that calls it stands before Start. */
  onCancel?(): void;
  onStart(seats: Record<string, SeatSpec>): void;
}

/**
 * Who plays which side, and Start with the chosen seats. Two blocks: the rows and the actions,
 * so a dialog can lay them out as it needs.
 */
export function SeatSetup({ sides, currentSeats, title, onCancel, onStart }: SeatSetupProps) {
  // Only sides the user has touched are stored. Others show the seat they have now, or a default.
  const [touched, setTouched] = useState<Record<string, SeatDraft>>({});

  const rows: SeatRow[] = sides.map((side, position) => {
    const seat = currentSeats[side.id];
    const base = seat === undefined ? defaultDraft(position) : seatDraft(seat);
    return { side, draft: touched[side.id] ?? base };
  });

  const update = (sideId: string, patch: Partial<SeatDraft>) =>
    setTouched((previous) => {
      const base = rows.find((row) => row.side.id === sideId)?.draft ?? defaultDraft(0);
      return { ...previous, [sideId]: { ...base, ...patch } };
    });

  const start = () => {
    const seats: Record<string, SeatSpec> = {};
    for (const { side, draft } of rows) seats[side.id] = seatSpec(draft);
    onStart(seats);
  };

  return (
    <>
      <div className="seat-setup">
        {title !== undefined && <h3 className="seat-setup-title">{title}</h3>}
        {sides.length === 0 ? (
          <p className="placeholder">Pick a variant to choose who plays.</p>
        ) : (
          <ul className="seat-list">
            {rows.map(({ side, draft }, position) => (
              <li key={side.id} className="seat">
                <div className="seat-row">
                  <span className={`swatch ${sideClassName(position)}`} aria-hidden="true" />
                  <span className="seat-name">{side.name}</span>
                  <div className="segmented" role="group" aria-label={`Who plays ${side.name}`}>
                    {SEAT_KINDS.map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={draft.kind === kind}
                        onClick={() => update(side.id, { kind })}
                      >
                        {seatLabel({ kind })}
                      </button>
                    ))}
                  </div>
                </div>
                {draft.kind === 'search' && (
                  <div className="search-options">
                    <label className="field">
                      <span>Depth</span>
                      <select className="select" value={draft.depth} onChange={(event) => update(side.id, { depth: event.target.value })}>
                        {DEPTH_OPTIONS.map((depth) => (
                          <option key={depth} value={depth}>
                            {depth === 0 ? 'Auto' : depth}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Time per move</span>
                      <select className="select" value={draft.timeMs} onChange={(event) => update(side.id, { timeMs: event.target.value })}>
                        {TIME_OPTIONS.map((timeMs) => (
                          <option key={timeMs} value={timeMs}>
                            {timeMs} ms
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="dialog-actions">
        {onCancel !== undefined && (
          <button type="button" className="button" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" className="button primary" disabled={sides.length === 0} onClick={start}>
          Start
        </button>
      </div>
    </>
  );
}
