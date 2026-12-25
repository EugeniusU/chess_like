import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { VariantInfo } from '@chesslike/engine';
import { navigate } from '../router';
import type { SeatSpec } from '../protocol';
import type { EngineApi } from '../useEngine';
import { Dialog } from '../components/Dialog';
import { downloadVariant, readVariantFile } from './files';
import { JsonEditor } from './JsonEditor';
import { NO_STORAGE } from './messages';
import { FeedbackPanel } from './FeedbackPanel';
import { PlayDialog } from './PlayDialog';
import { FormBlocked, PresetForm } from './PresetForm';
import { RuleCards } from './RuleCards';
import { StatusBar, danger, notice, type StatusLine } from './StatusBar';
import { useEditor, type Editor } from './useEditor';

type View = 'form' | 'cards' | 'json';

/** The three views of the same draft. */
const VIEWS: readonly { id: View; label: string }[] = [
  { id: 'form', label: 'Form' },
  { id: 'cards', label: 'Cards' },
  { id: 'json', label: 'JSON' },
];

/** How long checking may take before the status chip mentions it. */
const CHECKING_DELAY_MS = 250;

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The variant's name: the whole's, else the one written in the draft. */
function draftName(editor: Editor): string {
  const name = editor.whole?.name ?? editor.draft.name;
  return typeof name === 'string' && name !== '' ? name : 'Untitled';
}

/**
 * The status the chip shows. "Checking…" appears only once checking takes longer than a blink:
 * every keystroke checks the draft again, and the chip would flicker on each of them.
 */
function useSteadyStatus(status: Editor['status']): Editor['status'] {
  const [steady, setSteady] = useState(status);

  useEffect(() => {
    if (status !== 'checking') {
      setSteady(status);
      return;
    }
    const timer = setTimeout(() => setSteady('checking'), CHECKING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [status]);

  return steady;
}

interface EditorPageProps {
  engine: EngineApi;
}

export function EditorPage({ engine }: EditorPageProps) {
  const editor = useEditor(engine.bases);
  const [view, setView] = useState<View>('form');
  const [statusLine, setStatusLine] = useState<StatusLine | null>(null);
  const [playOpen, setPlayOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  /** A share link to copy by hand, when the clipboard is not available. */
  const [link, setLink] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const name = draftName(editor);
  const shownStatus = useSteadyStatus(editor.status);
  // Nothing can be done before the shipped variants arrived: every draft is written against them.
  const idle = !editor.ready;
  const valid = editor.status === 'valid';
  const info = editor.result?.ok ? editor.result.info : null;
  const cards = editor.result?.ok ? editor.result.cards : null;

  useEffect(() => {
    document.title = `Variant editor: ${name}`;
  }, [name]);

  // Undo and redo from the keyboard. Inside a field the browser's own undo acts on its text;
  // inside a dialog the draft is not what is being edited.
  const { undo, redo } = editor;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable], dialog') !== null) return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const showJson = () => setView('json');

  const handlePlay = async (seats: Record<string, SeatSpec>) => {
    const started = await editor.play(seats);
    if (started) navigate({ page: 'play' });
    else {
      setPlayOpen(false);
      setStatusLine(danger('Fix the errors before playing.'));
    }
  };

  const handleSave = async () => {
    const outcome = await editor.save();
    switch (outcome.status) {
      case 'saved':
        setStatusLine(notice(`Saved "${outcome.entry.name}" to My variants.`));
        break;
      case 'unchanged':
        setStatusLine(notice('Already in My variants.'));
        break;
      case 'not-valid':
        setStatusLine(danger('Fix the errors before saving.'));
        break;
      case 'no-storage':
        setStatusLine(danger(NO_STORAGE));
        break;
    }
  };

  const handleShare = async () => {
    let url: string;
    try {
      url = await editor.share();
    } catch (error) {
      setStatusLine(danger(errorText(error)));
      return;
    }
    // Without a clipboard, or when it refuses, the link is shown to be copied by hand.
    try {
      await navigator.clipboard.writeText(url);
      setStatusLine(notice('Link copied. Anyone who opens it can play this variant.'));
    } catch {
      setLink(url);
    }
  };

  const handleNewFrom = (entry: VariantInfo) => {
    const question = `Start a new variant from ${entry.name}? The one you are editing is kept only if it is in My variants.`;
    if (!window.confirm(question)) return;
    editor.startFrom(entry.id);
    setNewOpen(false);
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // So that choosing the same file again is a new choice.
    input.value = '';
    if (file === undefined) return;
    try {
      const read = await readVariantFile(file);
      if ('draft' in read) {
        editor.load(read.draft, read.text);
        setStatusLine(null);
        // The JSON view is where the file's own text shows.
        setView('json');
      } else {
        setStatusLine(danger(`That is not a variant file: ${read.error}`));
      }
    } catch (error) {
      setStatusLine(danger(`That is not a variant file: ${errorText(error)}`));
    }
  };

  const errorCount = (editor.result?.issues.filter((issue) => issue.level === 'error').length ?? 0) + (editor.jsonError === null ? 0 : 1);
  const chip =
    shownStatus === 'valid'
      ? { text: 'Valid', className: 'chip chip-accent' }
      : shownStatus === 'checking'
        ? { text: 'Checking…', className: 'chip' }
        : { text: errorCount === 1 ? '1 error' : `${errorCount} errors`, className: 'chip chip-danger' };

  return (
    <div className="editor-page">
      <div className="editor-toolbar">
        <h1 className="editor-name">{name}</h1>
        <span className={chip.className} aria-live="polite">
          {chip.text}
        </span>
        <span className="toolbar-spacer" aria-hidden="true" />
        <button type="button" className="button primary" disabled={idle || !valid} onClick={() => setPlayOpen(true)}>
          Play
        </button>
        <button type="button" className="button" disabled={idle || !valid} onClick={() => void handleSave()}>
          Save
        </button>
        <button type="button" className="button" disabled={idle || !valid} onClick={() => void handleShare()}>
          Share
        </button>
        <button type="button" className="button" disabled={idle} onClick={() => downloadVariant(editor.draft)}>
          Export
        </button>
        <button type="button" className="button" disabled={idle} onClick={() => fileInput.current?.click()}>
          Import
        </button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={(event) => void handleImport(event)} />
        <button type="button" className="button" disabled={idle} onClick={() => setNewOpen(true)}>
          New
        </button>
        <button type="button" className="button" disabled={idle || !editor.canUndo} onClick={undo} title="Ctrl+Z">
          Undo
        </button>
        <button type="button" className="button" disabled={idle || !editor.canRedo} onClick={redo} title="Ctrl+Shift+Z">
          Redo
        </button>
      </div>

      <StatusBar status={statusLine} />

      {idle ? (
        <p className="placeholder editor-loading">Loading variants…</p>
      ) : (
        <div className="editor-columns">
          <div className="editor-pane editor-main">
            <div className="segmented view-switch" role="group" aria-label="View">
              {VIEWS.map((entry) => (
                <button key={entry.id} type="button" aria-pressed={view === entry.id} onClick={() => setView(entry.id)}>
                  {entry.label}
                </button>
              ))}
            </div>
            <div className="editor-view">
              {view === 'form' && <PresetForm editor={editor} shipped={engine.variants} onShowJson={showJson} />}
              {view === 'cards' &&
                (cards !== null && cards.length > 0 ? (
                  <RuleCards cards={cards} heading="h2" />
                ) : (
                  <FormBlocked editor={editor} onShowJson={showJson} />
                ))}
              {view === 'json' && <JsonEditor text={editor.text} error={editor.jsonError} onChange={editor.editJson} />}
            </div>
          </div>
          <FeedbackPanel editor={editor} shipped={engine.variants} />
        </div>
      )}

      {playOpen && info !== null && (
        <PlayDialog variantName={info.name} sides={info.sides} onStart={handlePlay} onClose={() => setPlayOpen(false)} />
      )}

      {newOpen && (
        <Dialog title="Start from a shipped variant" className="dialog-narrow" onClose={() => setNewOpen(false)}>
          <div className="dialog-body">
            <div className="variant-list" role="group" aria-label="Shipped variants">
              {engine.variants.map((entry) => (
                <button key={entry.id} type="button" className="variant-card" onClick={() => handleNewFrom(entry)}>
                  <span className="variant-card-name">{entry.name}</span>
                  <span className="size">
                    {entry.files}×{entry.ranks}
                  </span>
                  {entry.description !== null && <span className="variant-card-description">{entry.description}</span>}
                </button>
              ))}
            </div>
          </div>
          <div className="dialog-actions">
            <button type="button" className="button" onClick={() => setNewOpen(false)}>
              Cancel
            </button>
          </div>
        </Dialog>
      )}

      {link !== null && (
        <Dialog title="Link to this variant" className="dialog-narrow" onClose={() => setLink(null)}>
          <div className="dialog-body">
            <p className="dialog-text">The link could not be copied. Copy it from here: anyone who opens it can play this variant.</p>
            <input
              className="input"
              readOnly
              value={link}
              aria-label="Link to this variant"
              onFocus={(event) => event.target.select()}
            />
          </div>
        </Dialog>
      )}
    </div>
  );
}
