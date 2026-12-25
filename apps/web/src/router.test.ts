import { describe, expect, it } from 'vitest';
import { hashFor, parseHash } from './router';

describe('routes', () => {
  it('read the hash', () => {
    expect(parseHash('')).toEqual({ page: 'play' });
    expect(parseHash('#/')).toEqual({ page: 'play' });
    expect(parseHash('#/anything')).toEqual({ page: 'play' });
    expect(parseHash('#/editor')).toEqual({ page: 'editor' });
    expect(parseHash('#/v/')).toEqual({ page: 'play' });
    expect(parseHash('#/v/c1.abc_-123')).toEqual({ page: 'shared', payload: 'c1.abc_-123' });
  });

  it('write the hash they read', () => {
    for (const route of [{ page: 'play' } as const, { page: 'editor' } as const, { page: 'shared', payload: 'j1.e30' } as const]) {
      expect(parseHash(hashFor(route))).toEqual(route);
    }
    expect(hashFor({ page: 'editor' })).toBe('#/editor');
  });
});
