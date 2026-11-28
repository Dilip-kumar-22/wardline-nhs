import { useEffect, type ReactNode } from 'react';
import { DataModeProvider } from '../app/data-mode-context';
import { useSeries } from '../app/series-context';
import type { SeriesBundle } from '../data/series';
import { Icon } from './Icon';

/**
 * Like DataGate, for the second bundle: nothing numeric is shown until it is fetched, hash-checked and validated, and every
 * figure inside carries that dataset's status, never the HES one.
 */
export function SeriesGate({ children }: { children: (series: SeriesBundle) => ReactNode }) {
  const { state, ensure, retry } = useSeries();
  useEffect(() => {
    ensure();
  }, [ensure]);

  if (state.status === 'idle' || state.status === 'loading') {
    return (
      <div className="wl-loading">
        <p className="wl-notice" aria-live="polite">
          <strong>Loading the monthly emergency-admissions series.</strong> Each file is hash-checked before anything is shown.
        </p>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <section className="wl-unavailable" role="alert" aria-labelledby="series-error">
        <div className="wl-unavailable__head">
          <Icon name="unavailable" size={22} />
          <h2 id="series-error">The emergency-admissions series cannot be shown</h2>
        </div>
        <p>{state.error.message}</p>
        <p>
          Nothing is substituted. Rebuild it with <code>python -m wardline.cli build --mode series</code>, then retry.
        </p>
        <p>
          <button type="button" className="wl-btn" onClick={retry}>
            Retry loading
          </button>
        </p>
      </section>
    );
  }
  return <DataModeProvider mode="official_series">{children(state.series)}</DataModeProvider>;
}
