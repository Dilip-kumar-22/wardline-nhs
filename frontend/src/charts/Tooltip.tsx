import type { ReactNode } from 'react';

/**
 * Supplementary tooltip (the accessible name on each mark and the table view carry the same facts; hover is never required).
 * Positioned from the mark's own coordinates; near the left/right edge it aligns to that edge instead of centring, so it
 * never overflows a narrow phone chart. No measurement, no layout shift, pointer-events none.
 */
export function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const align = x < width * 0.28 ? 'start' : x > width * 0.72 ? 'end' : 'mid';
  return (
    <div className="wl-tip" data-align={align} style={{ left: x, top: y }} aria-hidden="true">
      {children}
    </div>
  );
}
