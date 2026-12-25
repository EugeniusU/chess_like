/**
 * "My variants": variant data saved in this browser, and the editor's working draft. Storage
 * can be unavailable (private mode, quota); every function then behaves as if the library
 * were empty or read-only.
 */
import { useSyncExternalStore } from 'react';

export interface LibraryEntry {
  id: string;
  name: string;
  description: string | null;
  /** The shipped variant this one extends, when it does. */
  baseId: string | null;
  savedAt: string;
  /** The variant as saved: the thin form with `extends`, or a complete definition. */
  def: Record<string, unknown>;
}

/** What the editor keeps between visits: the draft, and the JSON text when the user typed it. */
export interface DraftSnapshot {
  draft: Record<string, unknown>;
  /** Null when the JSON view shows the draft's canonical text. */
  text: string | null;
}

type StoredEntry = Omit<LibraryEntry, 'id'>;

const LIBRARY_KEY = 'chess_like.library.v1';
const DRAFT_KEY = 'chess_like.draft.v1';
const EMPTY: LibraryEntry[] = [];

let cache: LibraryEntry[] | null = null;
const listeners = new Set<() => void>();
let watching = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function read<T>(key: string, fallback: T): T {
  try {
    const text = window.localStorage.getItem(key);
    return text === null ? fallback : (JSON.parse(text) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function notify(): void {
  cache = null;
  for (const listener of listeners) listener();
}

function entries(): LibraryEntry[] {
  if (cache === null) {
    // Entries that are not shaped like one (edited by hand, another app version) are skipped.
    cache = Object.entries(read<Record<string, StoredEntry>>(LIBRARY_KEY, {}))
      .filter(([, entry]) => isRecord(entry) && isRecord(entry.def))
      .map(([id, entry]) => ({ ...entry, id, description: typeof entry.description === 'string' ? entry.description : null }))
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }
  return cache;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!watching) {
    watching = true;
    // Another tab may have changed the library or cleared storage.
    window.addEventListener('storage', (event) => {
      if (event.key === LIBRARY_KEY || event.key === null) notify();
    });
  }
  return () => {
    listeners.delete(listener);
  };
}

/** The library, newest first. */
export function listLibrary(): LibraryEntry[] {
  return entries();
}

export function getLibraryEntry(id: unknown): LibraryEntry | null {
  return typeof id === 'string' ? (entries().find((entry) => entry.id === id) ?? null) : null;
}

/** The library, newest first, kept up to date. */
export function useLibrary(): LibraryEntry[] {
  return useSyncExternalStore(subscribe, entries, () => EMPTY);
}

/** Saves or replaces a variant by its id. Returns the entry, or null when storage refused. */
export function saveToLibrary(def: Record<string, unknown>): LibraryEntry | null {
  if (typeof def.id !== 'string' || typeof def.name !== 'string') return null;
  const entry: StoredEntry = {
    name: def.name,
    description: typeof def.description === 'string' ? def.description : null,
    baseId: typeof def.extends === 'string' ? def.extends : null,
    savedAt: new Date().toISOString(),
    def,
  };
  const stored = read<Record<string, StoredEntry>>(LIBRARY_KEY, {});
  stored[def.id] = entry;
  if (!write(LIBRARY_KEY, stored)) return null;
  notify();
  return { id: def.id, ...entry };
}

export function removeFromLibrary(id: string): void {
  const stored = read<Record<string, StoredEntry>>(LIBRARY_KEY, {});
  delete stored[id];
  if (write(LIBRARY_KEY, stored)) notify();
}

/** Whether two variant objects say the same thing, whatever their key order. */
export function sameVariant(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => sameVariant(item, b[i]));
  }
  if (!isRecord(a) || !isRecord(b) || Object.keys(a).length !== Object.keys(b).length) return false;
  return Object.keys(a).every((key) => sameVariant(a[key], b[key]));
}

export function loadDraft(): DraftSnapshot | null {
  const stored = read<Partial<DraftSnapshot>>(DRAFT_KEY, {});
  return isRecord(stored.draft) ? { draft: stored.draft, text: typeof stored.text === 'string' ? stored.text : null } : null;
}

export function saveDraft(snapshot: DraftSnapshot): void {
  write(DRAFT_KEY, { draft: snapshot.draft, text: snapshot.text });
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}

export const DRAFT_ID = 'my-variant';

/** A new variant that extends a shipped variant and changes nothing yet. */
export function draftFor(baseId: string, baseName: string): Record<string, unknown> {
  return { specVersion: 1, id: DRAFT_ID, version: '0.1.0', name: `My ${baseName}`, extends: baseId };
}

/** "My chess 2" → "my-chess-2"; ids are lowercase with hyphens. */
export function slugFor(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || DRAFT_ID;
}
