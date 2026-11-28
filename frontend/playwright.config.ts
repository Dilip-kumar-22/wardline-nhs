import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests use the production build served by `vite preview` and the installed
 * Microsoft Edge so no browser download is needed. Override with WARDLINE_BROWSER_CHANNEL=chrome|chromium.
 */
const channel = process.env.WARDLINE_BROWSER_CHANNEL ?? 'msedge';

/**
 * Override the preview port when the default is reserved or already in use.
 */
const port = Number.parseInt(process.env.WARDLINE_E2E_PORT ?? '4173', 10);
const origin = `http://localhost:${port.toString()}`;

/**
 * Each worker starts a browser and verifies the data bundle on page load.
 * Four workers are used by default. Set WARDLINE_E2E_WORKERS to suit the test machine.
 */
const workers = Number.parseInt(process.env.WARDLINE_E2E_WORKERS ?? '4', 10);

/**
 * The GitHub Pages variant (sub-path, hash routes) is a separate build, served as Pages serves it (no rewrite of unknown
 * paths). WARDLINE_PAGES_DIST names an already built site, which is how CI tests the very artifact it deploys.
 */
const pagesPort = Number.parseInt(process.env.WARDLINE_PAGES_PORT ?? '4175', 10);
const pagesSite = `http://localhost:${pagesPort.toString()}/wardline-nhs/`;
const prebuilt = process.env.WARDLINE_PAGES_DIST;
const pagesDist = prebuilt ?? 'dist-pages';
const pagesServe = `node tests/pages-server.mjs ${pagesDist} /wardline-nhs/ ${pagesPort.toString()}`;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: Number.isInteger(workers) && workers > 0 ? workers : 4,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: origin,
    channel,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'handbook', testDir: 'tests/handbook', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'pages-site', testDir: 'tests/pages', use: { baseURL: pagesSite, viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    {
      command: `npm run build && npx vite preview --port ${port.toString()} --strictPort`,
      url: origin,
      reuseExistingServer: true,
      timeout: 180_000,
    },
    {
      command: prebuilt ? pagesServe : `npm run build -- --outDir ${pagesDist} && ${pagesServe}`,
      url: pagesSite,
      env: prebuilt ? {} : { WARDLINE_BASE: '/wardline-nhs/', WARDLINE_ROUTER: 'hash' },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
