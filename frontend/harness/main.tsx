import '@fontsource-variable/archivo/wght.css';
import '@fontsource/anton/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import '../src/styles/tokens.css';
import '../src/styles/base.css';
import '../src/styles/layout.css';
import '../src/styles/components.css';
import '../src/styles/charts.css';
import '../src/styles/pages.css';
import '../src/styles/present.css';
import { App } from '../src/app/App';
import { DataStateProvider } from '../src/app/data-context';
import { DataModeProvider } from '../src/app/data-mode-context';
import { ThemeProvider } from '../src/app/theme-context';
import { MODES, type DataModeState } from '../src/data/dataMode';

const params = new URLSearchParams(location.search);
const requested = params.get('mode');
/** DEV ONLY: forces the dataset-mode chip and banner so every mode can be reviewed. The production app never reads this (ADR-002). */
const forced: DataModeState | null = requested !== null && requested in MODES ? (requested as DataModeState) : null;
const path = params.get('path') ?? '/';

const container = document.getElementById('root');
if (!container) throw new Error('harness: #root missing');

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      <DataStateProvider>
        <DataModeProvider mode={forced ?? 'official_final'}>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </DataModeProvider>
      </DataStateProvider>
    </ThemeProvider>
  </StrictMode>,
);
