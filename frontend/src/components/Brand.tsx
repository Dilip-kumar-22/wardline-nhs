import { Link } from 'react-router';

/**
 * Original mark (not the NHS logo): a compass rose inside a ring. Four long cardinal spokes, four short
 * diagonal ticks and a centre point: a ward plan read as an instrument.
 */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false" fill="none" stroke="currentColor">
      <circle cx="20" cy="20" r="18" strokeWidth="1.5" />
      <path d="M20 6.5v8.5M20 25v8.5M6.5 20H15M25 20h8.5" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M10.7 10.7l3.1 3.1M26.2 26.2l3.1 3.1M29.3 10.7l-3.1 3.1M13.8 26.2l-3.1 3.1" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="20" cy="20" r="2.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Brand() {
  return (
    <Link to="/" className="wl-brand">
      <BrandMark />
      <span className="wl-brand__text">
        <span className="wl-wordmark">
          wardline<span className="wl-wordmark__dot">.</span>
        </span>
        <span className="wl-brand__tag">Research edition</span>
      </span>
      {/* The accessible name must contain the visible text (WCAG 2.5.3); this only adds the destination. */}
      <span className="sr-only"> (home)</span>
    </Link>
  );
}
