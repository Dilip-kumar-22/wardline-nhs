import { createContext, useContext, type ReactNode } from 'react';
import type { DataModeState } from '../data/dataMode';

const DataModeContext = createContext<DataModeState>('none');

/**
 * The active dataset mode. In Gate G1 no data bundle exists, so the app runs with mode 'none'.
 * Later gates derive this from the verified manifest; there is no URL/debug override, so a mode can
 * never be claimed that the loaded data does not carry.
 */
export function DataModeProvider({ mode = 'none', children }: { mode?: DataModeState; children: ReactNode }) {
  return <DataModeContext value={mode}>{children}</DataModeContext>;
}

export function useDataMode(): DataModeState {
  return useContext(DataModeContext);
}
