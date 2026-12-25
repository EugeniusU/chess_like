import { useId } from 'react';

interface JsonEditorProps {
  /** The draft as text: what the user typed, or the draft printed in the editor's own form. */
  text: string;
  /** Why the text is not JSON; null when it parses. */
  error: string | null;
  onChange(text: string): void;
}

/**
 * The draft itself as JSON. Every keystroke becomes the draft's text, so the user's formatting is
 * kept while typing; a change in the form rewrites the text.
 */
export function JsonEditor({ text, error, onChange }: JsonEditorProps) {
  const id = useId();
  const errorId = useId();

  return (
    <div className="json-editor">
      <label className="field-label" htmlFor={id}>
        The variant as JSON
      </label>
      <textarea
        id={id}
        className="json-text"
        spellCheck={false}
        value={text}
        aria-invalid={error !== null || undefined}
        aria-describedby={error !== null ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error !== null && (
        <p className="field-hint is-danger" id={errorId}>
          This is not JSON: {error}
        </p>
      )}
    </div>
  );
}
