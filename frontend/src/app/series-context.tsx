import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BundleError } from '../data/bundle';
import { loadSeries, type SeriesBundle } from '../data/series';

export type SeriesState = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; series: SeriesBundle } | { status: 'error'; error: BundleError };

interface SeriesContextValue {
  readonly state: SeriesState;
  /** Start loading if nothing has been loaded yet. Safe to call repeatedly. */
  readonly ensure: () => void;
  readonly retry: () => void;
}

const SeriesContext = createContext<SeriesContextValue | null>(null);

export const DEFAULT_SERIES_URL = `${import.meta.env.BASE_URL}data/ae`;

/**
 * The second bundle is loaded only when a page that needs it is opened, verified the same way as the first, and kept for
 * the rest of the visit. `initialState` lets tests supply a ready bundle without the network.
 */
export function SeriesProvider({ children, baseUrl = DEFAULT_SERIES_URL, initialState, fetchImpl }: { children: ReactNode; baseUrl?: string; initialState?: SeriesState; fetchImpl?: typeof fetch }) {
  const [state, setState] = useState<SeriesState>(initialState ?? { status: 'idle' });
  const started = useRef(initialState !== undefined && initialState.status !== 'idle');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const start = useCallback(() => {
    started.current = true;
    setState({ status: 'loading' });
    loadSeries(baseUrl, fetchImpl ? { fetchImpl } : {}).then(
      (series) => {
        if (mounted.current) setState({ status: 'ready', series });
      },
      (error: unknown) => {
        if (mounted.current) setState({ status: 'error', error: error instanceof BundleError ? error : new BundleError('network', error instanceof Error ? error.message : String(error)) });
      },
    );
  }, [baseUrl, fetchImpl]);

  const ensure = useCallback(() => {
    if (!started.current) start();
  }, [start]);

  const value = useMemo(() => ({ state, ensure, retry: start }), [state, ensure, start]);
  return <SeriesContext value={value}>{children}</SeriesContext>;
}

/** Without a provider (a test or harness that does not need it) the series is simply not loaded. */
const NOT_PROVIDED: SeriesContextValue = { state: { status: 'idle' }, ensure: () => undefined, retry: () => undefined };

export function useSeries(): SeriesContextValue {
  return useContext(SeriesContext) ?? NOT_PROVIDED;
}
