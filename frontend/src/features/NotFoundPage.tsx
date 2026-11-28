import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <section className="wl-notfound">
      <p className="wl-eyebrow">Not found</p>
      <h1 tabIndex={-1}>That page is not part of Wardline.</h1>
      <p className="wl-lede">
        Check the address, or go back to the <Link to="/">overview</Link>.
      </p>
    </section>
  );
}
