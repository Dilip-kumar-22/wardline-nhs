/**
 * Simulates GitHub Pages for a project site: serves a build made with WARDLINE_BASE and WARDLINE_ROUTER=hash from
 * <tmp>/<base>/ with a plain static server (no rewrite of unknown paths, like Pages) and checks it in a real browser.
 *
 *   node pages-smoke.mjs <dist> <base, e.g. /wardline-nhs/> <frontend folder with node_modules>
 *
 * Fails (exit 1) on a console error, a failed request, a request outside the base path or the origin, a view without
 * its heading, a missing handbook or data file, or horizontal overflow at 390 px.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const [dist, base, frontend] = process.argv.slice(2);
if (!dist || !base?.startsWith('/') || !base.endsWith('/') || !frontend) {
  console.error('usage: node pages-smoke.mjs <dist> </base/> <frontend folder>');
  process.exit(2);
}
const require = createRequire(path.join(path.resolve(frontend), 'package.json'));
const { chromium } = require('@playwright/test');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith(base)) return res.writeHead(404).end('outside the project site');
  let file = path.join(path.resolve(dist), decodeURIComponent(url.pathname.slice(base.length)));
  if (!file.startsWith(path.resolve(dist))) return res.writeHead(403).end();
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(await readFile(file));
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const site = `${origin}${base}`;

const problems = [];
const browser = await chromium.launch({ channel: process.env.WARDLINE_BROWSER_CHANNEL ?? 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  // Playwright's 'networkidle' fires once per navigation; data fetched later (lazy series loading) needs its own count
  const inFlight = new Set();
  page.on('request', (r) => inFlight.add(r));
  page.on('requestfinished', (r) => inFlight.delete(r));
  page.on('requestfailed', (r) => inFlight.delete(r));
  const settle = async () => {
    for (let quiet = 0, waited = 0; quiet < 8 && waited < 600; waited += 1) {
      await page.waitForTimeout(100);
      quiet = inFlight.size === 0 ? quiet + 1 : 0;
    }
  };
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  // the browser itself aborts a favicon fetch when the page changes; every other failure counts
  page.on('requestfailed', (r) => (r.url().endsWith('/favicon.svg') && r.failure()?.errorText === 'net::ERR_ABORTED') || problems.push(`request failed (${r.failure()?.errorText}): ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`HTTP ${r.status()}: ${r.url()}`));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(site) && !u.startsWith('data:')) problems.push(`request outside the site: ${u}`);
  });

  const views = [
    ['', /rhythm of care/i],
    ['#/seasonal', /seasonal atlas/i],
    ['#/patients', /who receives care/i],
    ['#/pathways', /how care begins/i],
    ['#/emergency', /emergency demand/i],
    ['#/evidence', /evidence, not assumptions/i],
    ['#/forecast', /forecast lab/i],
    ['#/methodology', /how the research works/i],
    ['#/present?route=3&slide=3', /monthly and seasonal patterns/i],
  ];
  for (const [hash, heading] of views) {
    await page.goto(`${site}${hash}`);
    await settle(); // leaving a page mid-fetch would look like a failed request
    await page.reload(); // a deep link must work on first load, not only after in-app navigation
    try {
      await page.getByRole('heading', { name: heading }).first().waitFor({ timeout: 30_000 });
      await page.waitForFunction(() => !/Loading (verified data|the monthly)/.test(document.body.innerText), null, { timeout: 30_000 });
      await settle();
    } catch {
      problems.push(`${hash || '(home)'}: no heading ${heading}`);
    }
  }
  await page.goto(site);
  await page.waitForFunction(() => /\d{2},\d{3},\d{3}/.test(document.querySelector('main')?.innerText ?? ''), null, { timeout: 30_000 });
  for (const href of [`${base}handbook.html`, `${base}data/official/observations.json`, `${base}data/ae/observations.json`]) {
    if ((await page.locator(`a[href="${href}"]`).count()) !== 1) problems.push(`the Overview has no link to ${href}`);
    const status = await page.evaluate((u) => fetch(u).then((r) => r.status), href);
    if (status !== 200) problems.push(`${href}: HTTP ${status}`);
  }
  await settle();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [hash] of views.slice(0, 8)) {
    await page.goto(`${site}${hash}`);
    await page.waitForFunction(() => !/Loading (verified data|the monthly)/.test(document.body.innerText), null, { timeout: 30_000 });
    await settle();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) problems.push(`${hash || '(home)'}: ${over}px horizontal overflow at 390px`);
  }
} finally {
  await browser.close();
  server.close();
}
console.log(problems.length ? `Pages simulation FAILED:\n  ${[...new Set(problems)].slice(0, 20).join('\n  ')}` : 'Pages simulation passed: 9 routes (reloaded), handbook and data links, no errors, no off-site requests, no overflow at 390 px');
process.exit(problems.length ? 1 : 0);
