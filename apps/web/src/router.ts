/**
 * Hash routing, without a library: `#/` plays, `#/editor` edits, `#/v/<payload>` opens a
 * shared variant.
 */
import { useCallback, useEffect, useState } from 'react';

export type Route =
  | { page: 'play' }
  | { page: 'editor' }
  /** A variant in a share link. */
  | { page: 'shared'; payload: string };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '').split('?')[0] ?? '';
  if (path === '/editor') return { page: 'editor' };
  if (path.startsWith('/v/') && path.length > 3) return { page: 'shared', payload: path.slice(3) };
  return { page: 'play' };
}

export function hashFor(route: Route): string {
  switch (route.page) {
    case 'play':
      return '#/';
    case 'editor':
      return '#/editor';
    case 'shared':
      return `#/v/${route.payload}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = hashFor(route);
}

export function useRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const go = useCallback((next: Route) => navigate(next), []);
  return [route, go];
}
