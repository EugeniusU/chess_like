import { hashFor, useRoute } from '../router';
import { EditorPage } from '../editor/EditorPage';
import { SharedVariantPage } from '../editor/SharedVariantPage';
import { useEngine } from '../useEngine';
import { PlayPage } from './PlayPage';

/**
 * The app shell: the one connection to the engine, the global header, the engine's error banner,
 * and the page of the current route.
 */
export function App() {
  const [route] = useRoute();
  const engine = useEngine();
  const { error, dismissError } = engine;
  const onPlay = route.page === 'play';

  return (
    <div className="app">
      <header className="app-header">
        <a className="brand" href={hashFor({ page: 'play' })}>
          chess_like
        </a>
        <nav className="app-nav" aria-label="Pages">
          <a href={hashFor({ page: 'play' })} aria-current={onPlay ? 'page' : undefined}>
            Play
          </a>
          <a href={hashFor({ page: 'editor' })} aria-current={route.page === 'editor' ? 'page' : undefined}>
            Variant editor
          </a>
        </nav>
      </header>

      {/* Every page talks to the engine, so its errors are shown on every page. */}
      {error !== null && (
        <div className="banner" role="alert">
          <span>{error}</span>
          <button type="button" className="banner-close" aria-label="Dismiss error" onClick={dismissError}>
            ×
          </button>
        </div>
      )}

      {/* The play page stays mounted while another page is shown: a game started from the editor
          or from a share link then appears on it at once, with its state. */}
      <div className="page" hidden={!onPlay}>
        <PlayPage engine={engine} active={onPlay} />
      </div>

      {route.page === 'editor' && <EditorPage engine={engine} />}
      {route.page === 'shared' && <SharedVariantPage payload={route.payload} />}
    </div>
  );
}
