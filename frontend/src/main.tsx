import '@fontsource-variable/archivo/wght.css';
import '@fontsource/anton/latin-400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/charts.css';
import './styles/pages.css';
import './styles/present.css';
import './styles/forced-colors.css';
import { App } from './app/App';
import { DataProvider } from './app/data-context';
import { SeriesProvider } from './app/series-context';
import { ThemeProvider } from './app/theme-context';

const container = document.getElementById('root');
if (!container) throw new Error('Wardline: #root element is missing from index.html');

/** GitHub Pages cannot send unknown paths to index.html, so that build uses hash routes (WARDLINE_ROUTER=hash). */
const hashRoutes = import.meta.env.VITE_ROUTER === 'hash';
const Router = hashRoutes ? HashRouter : BrowserRouter;

createRoot(container).render(
  <StrictMode>
    <ThemeProvider>
      {/* The mode shown in the shell is derived from the verified manifest (ADR-002); until a bundle loads it is 'none'. */}
      <DataProvider>
        <SeriesProvider>
          <Router basename={hashRoutes ? undefined : import.meta.env.BASE_URL}>
            <App />
          </Router>
        </SeriesProvider>
      </DataProvider>
    </ThemeProvider>
  </StrictMode>,
);
