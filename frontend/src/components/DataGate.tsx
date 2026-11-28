import type { ReactNode } from 'react';
import { useData } from '../app/data-context';
import type { BundleError } from '../data/bundle';
import type { Dataset } from '../data/dataset';
import { Icon } from './Icon';

const KIND_TITLE: Record<BundleError['kind'], string> = {
  network: 'The data bundle could not be loaded',
  integrity: 'The data bundle failed its integrity check',
  schema: 'The data bundle does not match its contract',
  version: 'The data bundle is from an unsupported version',
  unverified: 'The data bundle did not pass validation',
};

/**
 * Every data-driven view renders inside this gate. Until a bundle has been fetched, hash-verified and schema-validated,
 * the view shows an explicit loading or error state and NO numbers; there is no fallback dataset (ADR-002).
 */
export function DataGate({ children }: { children: (dataset: Dataset) => ReactNode }) {
  const { state, reload } = useData();
  if (state.status === 'loading') {
    return (
      <div className="wl-loading">
        <p className="wl-notice" aria-live="polite">
          <strong>Loading verified data.</strong> Checking each file&apos;s SHA-256 against the manifest before anything is shown.
        </p>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <section className="wl-unavailable" role="alert" aria-labelledby="data-error">
        <div className="wl-unavailable__head">
          <Icon name="unavailable" size={22} />
          <h2 id="data-error">{KIND_TITLE[state.error.kind]}</h2>
        </div>
        <p>{state.error.message}</p>
        <p>
          Wardline never substitutes other data when the verified bundle cannot be used, so nothing is displayed. Rebuild it with{' '}
          <code>python -m wardline.cli build --mode official</code>, then retry.
        </p>
        <p>
          <button type="button" className="wl-btn" onClick={reload}>
            Retry loading
          </button>
        </p>
      </section>
    );
  }
  return <>{children(state.dataset)}</>;
}
