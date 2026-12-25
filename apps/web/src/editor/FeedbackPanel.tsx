import type { ValidationIssue, VariantInfo } from '@chesslike/engine';
import { Facts } from './Facts';
import type { Editor } from './useEditor';

interface FeedbackPanelProps {
  editor: Editor;
  /** The shipped variants, for the name of the base. */
  shipped: readonly VariantInfo[];
}

interface IssueListProps {
  issues: readonly ValidationIssue[];
  /** False under a field of the form, where the path would only repeat the field's name. */
  showPath?: boolean;
}

/** The engine's issues: the path in a code style, the message, the suggestion under it. */
export function IssueList({ issues, showPath = true }: IssueListProps) {
  if (issues.length === 0) return null;
  return (
    <ul className="issue-list">
      {issues.map((issue, i) => (
        <li key={`${issue.level}-${issue.path ?? ''}-${i}`} className={`issue ${issue.level === 'error' ? 'is-danger' : 'is-warning'}`}>
          {showPath && issue.path !== undefined && <code className="issue-path">{issue.path}</code>}
          <span className="issue-message">{issue.message}</span>
          {issue.suggestion !== undefined && <span className="issue-suggestion">{issue.suggestion}</span>}
        </li>
      ))}
    </ul>
  );
}

/** What the engine says about the draft: errors, notices, facts, and what the draft is. Always shown, in every view. */
export function FeedbackPanel({ editor, shipped }: FeedbackPanelProps) {
  const result = editor.result;
  const issues = result?.issues ?? [];
  const errors = issues.filter((issue) => issue.level === 'error');
  const notices = issues.filter((issue) => issue.level === 'warning');
  const facts = result !== null && result.ok && result.facts !== null && result.info !== null ? { facts: result.facts, info: result.info } : null;

  // The base's name, or its id when it is not a shipped variant the editor knows.
  const baseId = editor.baseId;
  const baseName = baseId === null ? null : (shipped.find((entry) => entry.id === baseId)?.name ?? baseId);

  return (
    <aside className="editor-pane feedback" aria-label="Feedback">
      <section className="feedback-section">
        <h2 className="feedback-section-title">Errors</h2>
        {editor.jsonError !== null && <p className="issue-message is-danger">{editor.jsonError}</p>}
        <IssueList issues={errors} />
        {editor.status === 'valid' && <p className="no-errors">No errors.</p>}
      </section>

      {notices.length > 0 && (
        <section className="feedback-section">
          <h2 className="feedback-section-title">Notices</h2>
          <IssueList issues={notices} />
        </section>
      )}

      {facts !== null && (
        <section className="feedback-section">
          <h2 className="feedback-section-title">Facts</h2>
          <Facts facts={facts.facts} info={facts.info} />
        </section>
      )}

      <section className="feedback-section">
        <h2 className="feedback-section-title">What this is</h2>
        <p className="feedback-text">{baseName === null ? 'A complete variant.' : `Extends ${baseName}.`}</p>
        {editor.unchanged && baseName !== null && <p className="feedback-text">No changes yet: this plays exactly like {baseName}.</p>}
      </section>
    </aside>
  );
}
