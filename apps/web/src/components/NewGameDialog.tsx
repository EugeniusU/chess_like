import { useState } from 'react';
import type { VariantInfo } from '@chesslike/engine';
import type { GameSource } from '../editor/engine';
import { openInEditor } from '../editor/openInEditor';
import { removeFromLibrary, type LibraryEntry } from '../editor/library';
import { useLibraryVariants, type LibraryVariant } from '../editor/useLibraryVariants';
import type { SeatSpec } from '../protocol';
import { hashFor } from '../router';
import { Dialog, SeatSetup } from './Dialog';

interface NewGameDialogProps {
  open: boolean;
  /** False while there is no game, as on first load: the dialog can then not be dismissed. */
  closable: boolean;
  variants: readonly VariantInfo[];
  currentVariantId: string | null;
  currentSeats: Record<string, SeatSpec>;
  onStart(source: GameSource, seats: Record<string, SeatSpec>): void;
  onClose(): void;
}

export function NewGameDialog({ open, closable, variants, currentVariantId, currentSeats, onStart, onClose }: NewGameDialogProps) {
  if (!open) return null;
  return (
    <Dialog title="New game" closable={closable} onClose={onClose}>
      <SetupForm
        variants={variants}
        currentVariantId={currentVariantId}
        currentSeats={currentSeats}
        closable={closable}
        onStart={onStart}
        onClose={onClose}
      />
    </Dialog>
  );
}

/** What the user picked: a shipped variant, or one of My variants. */
type Choice = { kind: 'shipped'; id: string } | { kind: 'own'; id: string };

type SetupFormProps = Omit<NewGameDialogProps, 'open'>;

function SetupForm({ variants, currentVariantId, currentSeats, closable, onStart, onClose }: SetupFormProps) {
  const library = useLibraryVariants();
  // The variant the user clicked, if any; otherwise the one in progress, or the first one, is selected.
  const [chosen, setChosen] = useState<Choice | null>(null);

  // A variant the engine is still checking can be picked; one with errors cannot.
  const playable = library.filter(({ result }) => result === null || result.ok);
  const own = (id: string) => playable.find(({ entry }) => entry.id === id) ?? null;
  const shipped = (id: string) => variants.find((entry) => entry.id === id) ?? null;

  const selected: Choice | null =
    chosen !== null && (chosen.kind === 'shipped' ? shipped(chosen.id) : own(chosen.id)) !== null
      ? chosen
      : currentVariantId !== null && shipped(currentVariantId) !== null
        ? { kind: 'shipped', id: currentVariantId }
        : currentVariantId !== null && own(currentVariantId) !== null
          ? { kind: 'own', id: currentVariantId }
          : variants[0] !== undefined
            ? { kind: 'shipped', id: variants[0].id }
            : playable[0] !== undefined
              ? { kind: 'own', id: playable[0].entry.id }
              : null;

  // Whose sides the seats are chosen for comes from the selected variant's description; null while it is still being checked.
  const selectedOwn = selected?.kind === 'own' ? own(selected.id) : null;
  const info: VariantInfo | null = selected === null ? null : selected.kind === 'shipped' ? shipped(selected.id) : (selectedOwn?.result?.info ?? null);

  const handleStart = (seats: Record<string, SeatSpec>) => {
    if (selected === null) return;
    if (selected.kind === 'shipped') onStart({ variantId: selected.id }, seats);
    else if (selectedOwn !== null) onStart({ draft: selectedOwn.entry.def }, seats);
  };

  const handleEdit = (entry: LibraryEntry) => {
    // An entry of My variants is saved, so it replaces unsaved work without asking.
    openInEditor(entry.def, { ask: false });
  };

  const handleDelete = (entry: LibraryEntry) => {
    if (window.confirm(`Remove "${entry.name}" from My variants?`)) removeFromLibrary(entry.id);
  };

  return (
    <div className="dialog-body dialog-body-columns">
      <div className="variant-list" role="group" aria-label="Variants">
        <h3 className="variant-group-title">Shipped</h3>
        {variants.length === 0 && <p className="placeholder">Loading variants…</p>}
        {variants.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="variant-card"
            aria-pressed={selected?.kind === 'shipped' && selected.id === entry.id}
            onClick={() => setChosen({ kind: 'shipped', id: entry.id })}
          >
            <span className="variant-card-name">{entry.name}</span>
            <span className="size">
              {entry.files}×{entry.ranks}
            </span>
            {entry.description !== null && <span className="variant-card-description">{entry.description}</span>}
          </button>
        ))}

        <h3 className="variant-group-title">My variants</h3>
        {library.length === 0 && (
          <p className="placeholder">
            No variants of your own yet. <a href={hashFor({ page: 'editor' })}>Open the variant editor</a>
          </p>
        )}
        {library.map(({ entry, result }) => (
          <OwnVariantCard
            key={entry.id}
            entry={entry}
            result={result}
            selected={selected?.kind === 'own' && selected.id === entry.id}
            onPick={() => setChosen({ kind: 'own', id: entry.id })}
            onEdit={() => handleEdit(entry)}
            onDelete={() => handleDelete(entry)}
          />
        ))}
      </div>

      <SeatSetup
        title={info === null ? undefined : `Who plays ${info.name}?`}
        sides={info?.sides ?? []}
        currentSeats={currentSeats}
        onCancel={closable ? onClose : undefined}
        onStart={handleStart}
      />
    </div>
  );
}

interface OwnVariantCardProps {
  entry: LibraryEntry;
  /** The engine's verdict on the entry; null while it is being checked. */
  result: LibraryVariant['result'];
  selected: boolean;
  onPick(): void;
  onEdit(): void;
  onDelete(): void;
}

/** A variant of My variants: picked like a shipped one, and edited or deleted without being picked. */
function OwnVariantCard({ entry, result, selected, onPick, onEdit, onDelete }: OwnVariantCardProps) {
  const invalid = result?.ok === false;
  const info = result?.ok ? result.info : null;

  return (
    <div className="variant-card-row">
      <button type="button" className="variant-card" aria-pressed={selected} disabled={invalid} onClick={onPick}>
        <span className="variant-card-name">
          {entry.name}
          {invalid && <span className="chip chip-danger">Not valid</span>}
        </span>
        {info !== null ? (
          <>
            <span className="size">
              {info.files}×{info.ranks}
            </span>
            {info.description !== null && <span className="variant-card-description">{info.description}</span>}
          </>
        ) : invalid ? (
          entry.description !== null && <span className="variant-card-description">{entry.description}</span>
        ) : (
          <span className="variant-card-description">Checking…</span>
        )}
      </button>
      <span className="variant-card-tools">
        <button type="button" className="button small" onClick={onEdit} aria-label={`Edit ${entry.name}`}>
          Edit
        </button>
        <button type="button" className="button small danger" onClick={onDelete} aria-label={`Delete ${entry.name}`}>
          Delete
        </button>
      </span>
    </div>
  );
}
