/**
 * "My variants" with the engine's verdict on each: what the New game dialog needs to list
 * them and to know their sides.
 */
import { useEffect, useRef, useState } from 'react';
import type { Validation } from '@chesslike/engine';
import { validateDraft } from './engine';
import { useLibrary, type LibraryEntry } from './library';

export interface LibraryVariant {
  entry: LibraryEntry;
  /** Null while the engine is checking the variant. */
  result: Validation | null;
}

/** Changed entries are checked again; untouched ones keep their verdict. */
const keyOf = (entry: LibraryEntry): string => `${entry.id}\n${entry.savedAt}`;

export function useLibraryVariants(): LibraryVariant[] {
  const entries = useLibrary();
  const verdicts = useRef(new Map<string, Validation>());
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    for (const entry of entries) {
      const key = keyOf(entry);
      if (verdicts.current.has(key)) continue;
      void validateDraft(entry.def).then((result) => {
        if (!live) return;
        verdicts.current.set(key, result);
        setVersion((v) => v + 1);
      });
    }
    return () => {
      live = false;
    };
  }, [entries]);

  void version;
  return entries.map((entry) => ({ entry, result: verdicts.current.get(keyOf(entry)) ?? null }));
}
