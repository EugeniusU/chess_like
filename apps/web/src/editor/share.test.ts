import { describe, expect, it } from 'vitest';
import { decodeShare, encodeShare } from './share';

describe('share links', () => {
  it('carry variant data both ways, compressed', async () => {
    const def = { specVersion: 1, id: 'x', name: 'Fianchetto on the kingside ☕', rules: [{ winOnChecks: 3 }], setup: { white: { pawn: ['a2', 'b2', 'c2', 'd2', 'e2', 'f2', 'g2', 'h2'] } } };
    const payload = await encodeShare(def);
    expect(payload.startsWith('c1.')).toBe(true);
    // Safe in a URL without percent-encoding.
    expect(payload).not.toMatch(/[+=/?#]/);
    expect(await decodeShare(payload)).toEqual(def);
  });

  it('fall back to plain base64 when compression does not help, and read both forms', async () => {
    const payload = await encodeShare({ id: 'x' });
    expect(payload.startsWith('j1.')).toBe(true);

    const plain = 'j1.' + btoa(String.fromCharCode(...new TextEncoder().encode('{"id":"y","name":"é"}'))).replace(/=+$/, '');
    expect(await decodeShare(plain)).toEqual({ id: 'y', name: 'é' });
  });

  it('refuse what is not a variant', async () => {
    await expect(decodeShare('hello')).rejects.toThrow('does not contain a variant');
    await expect(decodeShare('c1.!!!')).rejects.toThrow();
  });
});
