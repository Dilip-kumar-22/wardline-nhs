import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** External link: opens in a new tab without leaking the opener, and says so to assistive tech. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="wl-ext" href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <Icon name="external" size={14} />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
