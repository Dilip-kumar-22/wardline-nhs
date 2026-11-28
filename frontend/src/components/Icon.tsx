import type { ReactNode } from 'react';

export type IconName = 'menu' | 'close' | 'external' | 'available' | 'partial' | 'unavailable' | 'planned' | 'official' | 'neutral' | 'caution';

/**
 * Small original icon set on a 24px grid, 1.6 stroke. Status icons differ in SHAPE (tick, half circle,
 * slashed circle, dashed circle, diamond, triangle), so no meaning depends on colour alone.
 */
const SHAPES: Record<IconName, ReactNode> = {
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  external: (
    <>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </>
  ),
  available: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8 12.4l2.8 2.8L16.2 9.6" />
    </>
  ),
  partial: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" stroke="none" />
    </>
  ),
  unavailable: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M6 18L18 6" />
    </>
  ),
  planned: <circle cx="12" cy="12" r="8.5" strokeDasharray="3 3" />,
  official: <path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z" />,
  neutral: <circle cx="12" cy="12" r="8.5" />,
  caution: <path d="M12 4l9 16H3z" />,
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  );
}
