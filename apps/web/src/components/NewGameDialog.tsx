import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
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

interface NewGameDialogProps {
  open: boolean;
  /** False while there is no game, as on first load: the dialog can then not be dismissed. */
  closable: boolean;
  variants: readonly VariantInfo[];
  currentVariantId: string | null;
  currentSeats: Record<string, SeatSpec>;
  onStart(variantId: string, seats: Record<string, SeatSpec>): void;
  onClose(): void;
}

export function NewGameDialog({ open, closable, variants, currentVariantId, currentSeats, onStart, onClose }: NewGameDialogProps) {
  if (!open) return null;
  return (
    <DialogShell closable={closable} onClose={onClose}>
      <SetupForm
        variants={variants}
        currentVariantId={currentVariantId}
        currentSeats={currentSeats}
        closable={closable}
        onStart={onStart}
        onClose={onClose}
      />
    </DialogShell>
  );
}

/** A native modal dialog: focus stays inside, Escape asks to close, the rest of the page is inert. */
function DialogShell({ closable, onClose, children }: { closable: boolean; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog !== null && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="new-game-title"
      onCancel={(event) => {
        event.preventDefault();
        if (closable) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

/** One side of the selected variant and the seat currently chosen for it. */
interface SeatRow {
  side: SideInfo;
  draft: SeatDraft;
}

type SetupFormProps = Omit<NewGameDialogProps, 'open'>;

function SetupForm({ variants, currentVariantId, currentSeats, closable, onStart, onClose }: SetupFormProps) {
  // The variant the user clicked, if any; otherwise the first one is selected.
  const [chosenId, setChosenId] = useState<string | null>(null);
  // Only sides the user has touched are stored. Others show the seat they have now, or a default.
  const [touched, setTouched] = useState<Record<string, SeatDraft>>({});

  const variant = variants.find((v) => v.id === chosenId) ?? variants.find((v) => v.id === currentVariantId) ?? variants[0] ?? null;

  const rows: SeatRow[] = variant === null ? [] : variant.sides.map((side, position) => {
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
    if (variant === null) return;
    const seats: Record<string, SeatSpec> = {};
    for (const { side, draft } of rows) seats[side.id] = seatSpec(draft);
    onStart(variant.id, seats);
  };

  return (
    <>
      <h2 id="new-game-title" className="dialog-title">
        New game
      </h2>

      <div className="dialog-body">
        <div className="variant-list" role="group" aria-label="Variants">
          {variants.length === 0 && <p className="placeholder">Loading variants…</p>}
          {variants.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="variant-card"
              aria-pressed={entry.id === variant?.id}
              onClick={() => setChosenId(entry.id)}
            >
              <span className="variant-card-name">{entry.name}</span>
              <span className="size">
                {entry.files}×{entry.ranks}
              </span>
              {entry.description !== null && <span className="variant-card-description">{entry.description}</span>}
            </button>
          ))}
        </div>

        <div className="seat-setup">
          {variant === null ? (
            <p className="placeholder">Pick a variant to choose who plays.</p>
          ) : (
            <>
              <h3 className="seat-setup-title">Who plays {variant.name}?</h3>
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
            </>
          )}
        </div>
      </div>

      <div className="dialog-actions">
        {closable && (
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        )}
        <button type="button" className="button primary" disabled={variant === null} onClick={start}>
          Start
        </button>
      </div>
    </>
  );
}
