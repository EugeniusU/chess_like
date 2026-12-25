/** A line that says what an action led to. */
export interface StatusLine {
  text: string;
  tone: 'info' | 'danger';
}

export const notice = (text: string): StatusLine => ({ text, tone: 'info' });

export const danger = (text: string): StatusLine => ({ text, tone: 'danger' });

/** The outcome of the last action, or nothing. Its space stays reserved, so the page does not jump. */
export function StatusBar({ status }: { status: StatusLine | null }) {
  return (
    <p className={`status-line${status?.tone === 'danger' ? ' is-danger' : ''}`} role="status">
      {status?.text}
    </p>
  );
}
