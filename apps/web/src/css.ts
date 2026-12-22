import type { CSSProperties } from 'react';

/**
 * Inline CSS custom properties, for the few values that depend on the board geometry or on a
 * cell's screen position. Everything else lives in styles.css.
 */
export function cssVars(vars: Record<`--${string}`, string | number>): CSSProperties {
  return vars as CSSProperties;
}
