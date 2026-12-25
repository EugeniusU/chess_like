/**
 * Opening a variant in the editor. The editor reads the working draft from storage when it
 * mounts, so "open" means: store the draft as the working draft, then go to the editor. A
 * working draft that is not in My variants would be lost, so it is asked about first.
 */
import { navigate } from '../router';
import { gameSource } from './engine';
import { draftFor, listLibrary, loadDraft, sameVariant, saveDraft } from './library';
import { isRecord } from './model';

const REPLACE_QUESTION = 'Replace the variant you were editing? It is not saved in My variants.';

/** Whether the working draft is work that would be lost: there is one, and My variants does not have it. */
function unsavedWork(): boolean {
  const current = loadDraft();
  return current !== null && !listLibrary().some((entry) => sameVariant(entry.def, current.draft));
}

export interface OpenOptions {
  /** False replaces unsaved work without asking, for a variant the user asked for explicitly. */
  ask?: boolean;
}

/**
 * Makes `draft` the working draft and opens the editor. False when the user declined to replace
 * what they were editing.
 */
export function openInEditor(draft: Record<string, unknown>, { ask = true }: OpenOptions = {}): boolean {
  if (ask && unsavedWork() && !window.confirm(REPLACE_QUESTION)) return false;
  saveDraft({ draft, text: null });
  navigate({ page: 'editor' });
  return true;
}

/**
 * Opens the game in progress in the editor: as the variant data it was started from (a saved or
 * a shared variant), or, for a shipped variant, as a new variant that extends it.
 */
export async function openGameInEditor(shipped: { id: string; name: string }): Promise<boolean> {
  const source = await gameSource();
  return openInEditor(isRecord(source) ? source : draftFor(shipped.id, shipped.name));
}
