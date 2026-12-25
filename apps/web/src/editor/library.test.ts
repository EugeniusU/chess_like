import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Library from './library';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    key: (index) => [...map.keys()][index] ?? null,
  };
}

let storage: Storage;
let library: typeof Library;

beforeEach(async () => {
  vi.resetModules();
  storage = memoryStorage();
  vi.stubGlobal('window', { localStorage: storage, addEventListener: vi.fn() });
  library = await import('./library');
});

describe('My variants', () => {
  it('saves, replaces and removes variants, newest first', async () => {
    const { removeFromLibrary } = library;
    const first = library.saveToLibrary({ specVersion: 1, id: 'a', name: 'A', extends: 'classic' })!;
    expect(first).toMatchObject({ id: 'a', name: 'A', baseId: 'classic', description: null });

    const second = library.saveToLibrary({ specVersion: 1, id: 'b', name: 'B', description: 'Second' })!;
    expect(second.baseId).toBeNull();

    expect(library.listLibrary().map((entry) => entry.id)).toEqual(['b', 'a']);
    expect(library.getLibraryEntry('a')?.name).toBe('A');

    library.saveToLibrary({ specVersion: 1, id: 'a', name: 'A, revised' });
    expect(library.listLibrary().map((entry) => [entry.id, entry.name])).toEqual([['a', 'A, revised'], ['b', 'B']]);

    removeFromLibrary('b');
    expect(library.listLibrary().map((entry) => entry.id)).toEqual(['a']);
    removeFromLibrary('missing');
    expect(library.listLibrary()).toHaveLength(1);
  });

  it('refuses what is not a variant, and survives storage that cannot be used', () => {
    expect(library.saveToLibrary({ id: 'a' })).toBeNull();
    const failing = { getItem: () => '{not json', setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} };
    vi.stubGlobal('window', { localStorage: failing });
    expect(library.saveToLibrary({ id: 'a', name: 'A' })).toBeNull();
    expect(library.listLibrary()).toEqual([]);
    expect(library.loadDraft()).toBeNull();
  });

  it('skips entries that were not saved by the editor', () => {
    storage.setItem('chess_like.library.v1', JSON.stringify({ good: { name: 'Good', def: { id: 'good' }, savedAt: '2026-01-01' }, broken: { name: 'Broken' } }));
    expect(library.listLibrary().map((entry) => entry.id)).toEqual(['good']);
  });

  it('names variants for links', () => {
    expect(library.slugFor('My chess 2')).toBe('my-chess-2');
    expect(library.slugFor('  ☕  ')).toBe('my-variant');
  });

  it('tells the same variant whatever its key order', () => {
    expect(library.sameVariant({ a: 1, b: [1, { c: 2, d: 3 }] }, { b: [1, { d: 3, c: 2 }], a: 1 })).toBe(true);
    expect(library.sameVariant({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(library.sameVariant([1], { 0: 1 })).toBe(false);
  });
});

describe('the working draft', () => {
  it('is kept between visits, with the JSON text when it was typed', () => {
    expect(library.loadDraft()).toBeNull();
    library.saveDraft({ draft: { id: 'a' }, text: '{ "id": "a" }\n' });
    expect(library.loadDraft()).toEqual({ draft: { id: 'a' }, text: '{ "id": "a" }\n' });
    library.saveDraft({ draft: { id: 'a' }, text: null });
    expect(library.loadDraft()).toEqual({ draft: { id: 'a' }, text: null });
    library.clearDraft();
    expect(library.loadDraft()).toBeNull();
  });

  it('starts as a thin child of a shipped variant', () => {
    expect(library.draftFor('classic', 'Chess')).toEqual({ specVersion: 1, id: 'my-variant', version: '0.1.0', name: 'My Chess', extends: 'classic' });
  });
});
