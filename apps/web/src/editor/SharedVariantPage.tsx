/**
 * The page of a share link: the variant data in the URL, described and ready to play. It is
 * opened once from the link and then lives in this page's state; saving it or opening it in the
 * editor is up to the visitor.
 */
import { useEffect, useState } from 'react';
import type { Validation } from '@chesslike/engine';
import { hashFor, navigate } from '../router';
import type { SeatSpec } from '../protocol';
import { startGame, validateDraft } from './engine';
import { saveToLibrary } from './library';
import { NO_STORAGE } from './messages';
import { isRecord } from './model';
import { openInEditor } from './openInEditor';
import { decodeShare } from './share';
import { IssueList } from './FeedbackPanel';
import { Facts } from './Facts';
import { PlayDialog } from './PlayDialog';
import { RuleCards } from './RuleCards';
import { StatusBar, danger, notice, type StatusLine } from './StatusBar';

/** Where opening the link got to. */
type Opening =
  | { state: 'opening' }
  | { state: 'broken' }
  | { state: 'open'; draft: Record<string, unknown>; result: Validation };

interface SharedVariantPageProps {
  /** The variant data as the URL carries it. */
  payload: string;
}

/** The variant's name from what the link says, whether or not it is valid. */
function nameOf(draft: Record<string, unknown>, result: Validation): string {
  if (result.ok && result.info !== null) return result.info.name;
  return typeof draft.name === 'string' && draft.name !== '' ? draft.name : 'Untitled';
}

export function SharedVariantPage({ payload }: SharedVariantPageProps) {
  const [opening, setOpening] = useState<Opening>({ state: 'opening' });
  const [playOpen, setPlayOpen] = useState(false);
  const [statusLine, setStatusLine] = useState<StatusLine | null>(null);

  useEffect(() => {
    let live = true;
    setOpening({ state: 'opening' });
    setPlayOpen(false);
    setStatusLine(null);
    void (async () => {
      let data: unknown;
      try {
        data = await decodeShare(payload);
      } catch {
        if (live) setOpening({ state: 'broken' });
        return;
      }
      if (!isRecord(data)) {
        if (live) setOpening({ state: 'broken' });
        return;
      }
      try {
        const result = await validateDraft(data);
        if (live) setOpening({ state: 'open', draft: data, result });
      } catch {
        // The engine itself failed, which the error banner says: there is no variant to show.
        if (live) setOpening({ state: 'broken' });
      }
    })();
    return () => {
      live = false;
    };
  }, [payload]);

  const name = opening.state === 'open' ? nameOf(opening.draft, opening.result) : null;
  useEffect(() => {
    document.title = name ?? 'chess_like';
  }, [name]);

  if (opening.state === 'opening') {
    return (
      <div className="shared-page">
        <p className="placeholder">Opening the variant…</p>
      </div>
    );
  }

  if (opening.state === 'broken') {
    return (
      <div className="shared-page">
        <div className="shared-card">
          <p className="placeholder">This link does not contain a variant.</p>
          <a className="button" href={hashFor({ page: 'play' })}>
            Back to chess_like
          </a>
        </div>
      </div>
    );
  }

  const { draft, result } = opening;
  const info = result.ok && result.info !== null ? result.info : null;
  const cards = result.ok && result.cards !== null ? result.cards : [];
  const facts = result.ok && result.facts !== null && info !== null ? result.facts : null;
  const description = info?.description ?? (typeof draft.description === 'string' ? draft.description : null);
  // The library keeps variants by id and name; without them there is nothing to save under.
  const saveable = typeof draft.id === 'string' && typeof draft.name === 'string';

  const handleSave = () => {
    setStatusLine(saveToLibrary(draft) === null ? danger(NO_STORAGE) : notice('Saved to My variants.'));
  };

  const handlePlay = (seats: Record<string, SeatSpec>) => {
    startGame({ draft }, seats);
    navigate({ page: 'play' });
  };

  return (
    <div className="shared-page">
      <article className="shared-card" aria-label="Shared variant">
        <header className="shared-header">
          <h1 className="shared-name">{name}</h1>
          <span className="chip">Shared variant</span>
          {info !== null && (
            <span className="size">
              {info.files}×{info.ranks}
            </span>
          )}
        </header>
        {description !== null && <p className="variant-description">{description}</p>}

        {info !== null ? (
          <>
            <h2 className="shared-section-title">Rules</h2>
            <RuleCards cards={cards} />
          </>
        ) : (
          <>
            <h2 className="shared-section-title">Errors</h2>
            <IssueList issues={result.issues.filter((issue) => issue.level === 'error')} />
          </>
        )}

        {facts !== null && info !== null && (
          <>
            <h2 className="shared-section-title">Facts</h2>
            <Facts facts={facts} info={info} />
          </>
        )}

        <StatusBar status={statusLine} />
        <div className="shared-actions">
          <button type="button" className="button primary" disabled={info === null} onClick={() => setPlayOpen(true)}>
            Play
          </button>
          <button type="button" className="button" disabled={!saveable} onClick={handleSave}>
            Save to My variants
          </button>
          <button type="button" className="button" onClick={() => openInEditor(draft)}>
            Open in the editor
          </button>
        </div>
      </article>

      {playOpen && info !== null && (
        <PlayDialog variantName={info.name} sides={info.sides} onStart={handlePlay} onClose={() => setPlayOpen(false)} />
      )}
    </div>
  );
}
