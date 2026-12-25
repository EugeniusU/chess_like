import { describe, expect, it } from 'vitest';
import { readVariantFile, variantFileName } from './files';

describe('variant files', () => {
  it('are read with their own text, or refused', async () => {
    const read = await readVariantFile(new File(['{\n  "id": "a"\n}'], 'a.json'));
    expect(read).toEqual({ draft: { id: 'a' }, text: '{\n  "id": "a"\n}' });
    expect('error' in (await readVariantFile(new File(['[1]'], 'list.json')))).toBe(true);
    expect('error' in (await readVariantFile(new File(['{'], 'broken.json')))).toBe(true);
  });

  it('are named after the variant', () => {
    expect(variantFileName('My Chess 2')).toBe('my-chess-2.json');
    expect(variantFileName(undefined)).toBe('variant.json');
  });
});
