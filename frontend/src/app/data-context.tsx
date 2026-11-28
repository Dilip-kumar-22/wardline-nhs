import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BundleError, loadBundle } from '../data/bundle';
import type { Dataset } from '../data/dataset';
import { DataModeProvider } from './data-mode-context';

export type DataState = { status: 'loading' } | { status: 'ready'; dataset: Dataset } | { status: 'error'; error: BundleError };

interface DataContextValue {
  readonly state: DataState;
  readonly reload: () => void;
}

const DataContext = createContext<DataContextValue | null>(null);

export const DEFAULT_BUNDLE_URL = `${import.meta.env.BASE_URL}data/official`;

/**
 * Loads the verified bundle once per attempt and exposes loading / ready / error. A stale response (unmount, retry, or a
 * newer attempt) is ignored, so a slow earlier request can never overwrite a newer result. The dataset mode shown in the
 * shell is derived from the loaded manifest: it is never configurable from the URL (ADR-002).
 * `initialState` lets tests and the dev harness supply a ready dataset without the network.
 */
export interface DataProviderProps {
  children: ReactNode;
  baseUrl?: string;
  initialState?: DataState;
  fetchImpl?: typeof fetch;
}

export function DataStateProvider({ children, baseUrl = DEFAULT_BUNDLE_URL, initialState, fetchImpl }: DataProviderProps) {
  const [state, setState] = useState<DataState>(initialState ?? { status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const skip = initialState !== undefined && attempt === 0;

  useEffect(() => {
    if (skip) return;
    const controller = new AbortController();
    loadBundle(baseUrl, { signal: controller.signal, ...(fetchImpl ? { fetchImpl } : {}) }).then(
      (dataset) => {
        if (!controller.signal.aborted) setState({ status: 'ready', dataset });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: 'error', error: error instanceof BundleError ? error : new BundleError('network', error instanceof Error ? error.message : String(error)) });
      },
    );
    return () => {
      controller.abort();
    };
  }, [baseUrl, attempt, skip, fetchImpl]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo(() => ({ state, reload }), [state, reload]);
  return <DataContext value={value}>{children}</DataContext>;
}

/** The dataset mode shown in the shell comes from the loaded manifest, never from the URL (ADR-002). */
function ModeFromData({ children }: { children: ReactNode }) {
  const { state } = useData();
  return <DataModeProvider mode={state.status === 'ready' ? state.dataset.manifest.mode : 'none'}>{children}</DataModeProvider>;
}

export function DataProvider(props: DataProviderProps) {
  return (
    <DataStateProvider {...props}>
      <ModeFromData>{props.children}</ModeFromData>
    </DataStateProvider>
  );
}

export function useData(): DataContextValue {
  const value = useContext(DataContext);
  if (!value) throw new Error('useData must be used inside <DataProvider>');
  return value;
}
