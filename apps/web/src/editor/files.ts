/** Variant files: download the draft, read a file back in. */
import { parseJson, pretty } from './model';

export function variantFileName(name: unknown): string {
  const slug = typeof name === 'string' ? name.toLowerCase().replace(/[^a-z0-9]+/g, '-') : '';
  return `${slug || 'variant'}.json`;
}

export function downloadVariant(draft: Record<string, unknown>): void {
  const url = URL.createObjectURL(new Blob([pretty(draft)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = variantFileName(draft.name);
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** The draft in a file, with the file's own text for the JSON view. */
export async function readVariantFile(file: File): Promise<{ draft: Record<string, unknown>; text: string } | { error: string }> {
  const text = await file.text();
  const parsed = parseJson(text);
  return 'draft' in parsed ? { draft: parsed.draft, text } : { error: parsed.error };
}
