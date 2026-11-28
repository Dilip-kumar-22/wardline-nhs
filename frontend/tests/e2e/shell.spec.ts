import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ROUTES = [
  { path: '/', h1: 'The rhythm of care.', nav: 'Overview' },
  { path: '/seasonal', h1: 'Seasonal atlas.', nav: 'Seasonal atlas' },
  { path: '/patients', h1: 'Who receives care?', nav: 'Patient trends' },
  { path: '/pathways', h1: 'How care begins.', nav: 'Admission pathways' },
  { path: '/emergency', h1: 'Emergency demand.', nav: 'Emergency demand' },
  { path: '/evidence', h1: 'Evidence, not assumptions.', nav: 'Data & methods' },
  { path: '/forecast', h1: 'Forecast lab.', nav: 'Forecast lab' },
  { path: '/methodology', h1: 'How the research works.', nav: 'Methodology' },
] as const;

/** The chip names the dataset a view shows (ADR-020): the second series, both, or the HES annual release. */
const CHIP: Record<string, string> = { '/emergency': 'Official · monthly A&E series', '/forecast': 'Official · two releases' };

const THEME_NAMES = { editorial: 'Editorial Industrial', sage: 'Botanical Sage', night: 'Midnight Lab', blue: 'Clinical Blue' } as const;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
  return errors;
}

/** At <= 1024px the nav is a disclosure menu: open it if it is collapsed. */
async function openNavIfCollapsed(page: Page) {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
}

for (const r of ROUTES) {
  test(`${r.path}: headline, title, status chip, no console errors, no horizontal overflow`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(r.path);
    await expect(page.getByRole('heading', { level: 1, name: r.h1 })).toBeVisible();
    await expect(page).toHaveTitle(`${r.nav} · Wardline`);
    await expect(page.getByRole('status')).toContainText(CHIP[r.path] ?? 'Official · annual release', { timeout: 20_000 }); // derived from the verified manifest once the bundle has loaded and been hash-checked; slow on a busy machine
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'horizontal page overflow in px').toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test('unknown path renders the not-found page, not a blank screen', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/definitely-not-a-page');
  await expect(page.getByRole('heading', { level: 1, name: 'That page is not part of Wardline.' })).toBeVisible();
  expect(errors).toEqual([]);
});

// ---- accessibility: axe on every route in every theme (automated scan only; not full WCAG conformance) ----------
for (const [theme, themeName] of Object.entries(THEME_NAMES)) {
  for (const r of ROUTES) {
    test(`axe WCAG 2.2 AA: ${r.path} in ${themeName}`, async ({ page }) => {
      test.setTimeout(60_000); // the page loads and hash-verifies its data, then axe scans a long document; 30 s is tight on a busy machine
      await page.emulateMedia({ reducedMotion: 'reduce' }); // so contrast is measured on settled, fully opaque content
      await page.addInitScript((t) => {
        localStorage.setItem('wardline.theme', t);
      }, theme);
      await page.goto(r.path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      // Settle before measuring: data loaded, web fonts ready and no animation mid-flight, so contrast is read on final colours.
      await expect(page.locator('main')).not.toContainText('Loading verified data');
      await expect(page.locator('main')).not.toContainText('Loading the monthly emergency-admissions series', { timeout: 20_000 });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
      });
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map((n) => n.target.join(' ')) }))).toEqual([]);
    });
  }
}

// ---- theme ----------------------------------------------------------------------------------------------------
test('theme switching applies to the page, persists across reload, and only the name is stored', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'editorial');
  await page.getByRole('radio', { name: 'Midnight Lab' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await expect(page.getByRole('radio', { name: 'Midnight Lab' })).toBeChecked();
  const stored = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  expect(stored).toEqual({ 'wardline.theme': 'night' });
});

test('an invalid saved theme falls back to Editorial Industrial without breaking the page', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('wardline.theme', '<img src=x onerror=alert(1)>');
  });
  const errors = watchErrors(page);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'editorial');
  expect(errors).toEqual([]);
});

// ---- keyboard ---------------------------------------------------------------------------------------------------
test('keyboard: the first Tab stop is the skip link, and it moves focus to main', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  const address = page.url();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  expect(page.url()).toBe(address);
});

test('navigating moves focus to the new headline (route focus)', async ({ page }) => {
  await page.goto('/');
  await openNavIfCollapsed(page);
  await page.getByRole('link', { name: /Patient trends/ }).click();
  await expect(page).toHaveURL(/\/patients$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Who receives care?' })).toBeFocused();
});

test('desktop shows the sidebar nav and no menu button; mobile collapses it behind a menu', async ({ page }, testInfo) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  const menu = page.getByRole('button', { name: 'Menu' });
  if (testInfo.project.name === 'desktop') {
    await expect(nav).toBeVisible();
    await expect(menu).toBeHidden();
  } else {
    await expect(nav).toBeHidden();
    await menu.click();
    await expect(nav).toBeVisible();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(nav).toBeHidden();
    await expect(menu).toBeFocused();
  }
});

test('the open mobile menu passes axe', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'the collapsible menu only exists at <= 1024px');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

// ---- touch targets (docs/TESTING.md: 44px preferred) ------------------------------------------------------------------------
test('interactive controls are at least 44 x 44 CSS px', async ({ page }) => {
  await page.goto('/');
  await openNavIfCollapsed(page);
  const small: string[] = [];
  for (const sel of ['.wl-nav__link', '.wl-menu-btn', '.wl-theme__chip']) {
    for (const el of await page.locator(sel).all()) {
      if (!(await el.isVisible())) continue;
      const box = await el.boundingBox();
      if (box && (box.height < 43.5 || box.width < 43.5)) small.push(`${sel} ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  expect(small).toEqual([]);
});

// ---- responsive layout (docs/TESTING.md: nav collapses at 1024, two columns from 880, no overflow down to 320 reflow) -------------
const WIDTHS = [1440, 1280, 1025, 1024, 880, 879, 768, 640, 390, 320] as const;

test('no horizontal page overflow at any breakpoint width on any view (incl. 320px reflow)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sets its own viewport widths');
  test.setTimeout(120_000); // every width x every view, each load hash-verifying the data bundle
  const bad: string[] = [];
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const r of ROUTES) {
      await page.goto(r.path);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 0) bad.push(`${r.path} @${w}px: ${over}px`);
    }
  }
  expect(bad).toEqual([]);
});

test('breakpoints: the nav collapses into a menu at 1024px and below', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sets its own viewport widths');
  test.setTimeout(60_000);
  for (const [width, navCollapsed] of [[1025, false], [1024, true], [880, true], [768, true], [390, true]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/evidence');
    await expect(page.getByRole('button', { name: 'Menu' }), `Menu button @${width}`).toBeVisible({ visible: navCollapsed });
  }
});
test('overview: headline totals are three columns and the figure pair two columns from 880px, one below', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sets its own viewport widths');
  for (const [width, stats, pair] of [[1440, 3, 2], [880, 3, 2], [879, 1, 1], [390, 1, 1]] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.locator('.wl-pair')).toBeVisible();
    const cols = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    await expect.poll(() => cols('.wl-stats'), { message: `stat columns @${width}` }).toBe(stats); // poll: the media query settles a frame after the resize
    await expect.poll(() => cols('.wl-pair'), { message: `figure columns @${width}` }).toBe(pair);
  }
});

// ---- licences -------------------------------------------------------------------------------------------------------------
test('the build ships the licence texts of its libraries and fonts', async ({ page }) => {
  const res = await page.request.get('/third-party-licences.txt');
  expect(res.ok()).toBe(true);
  const text = await res.text();
  for (const name of ['react ', 'react-dom ', 'react-router ', 'zod ', 'd3-scale ', '@fontsource/anton ', '@fontsource-variable/archivo '])
    expect(text).toContain(`\n${name}`);
  expect(text).toContain('SIL OPEN FONT LICENSE');
  expect(text).toContain('Permission is hereby granted, free of charge');
});

// ---- layout stability ---------------------------------------------------------------------------------------------------
// On 2026-11-26 several views measured a layout shift of 0.81 at 1440 px: the footer was visible while data was being
// checked and then pushed away, and the header controls wrapped once the data and fonts had arrived.
test('a view does not jump as its data arrives (cumulative layout shift under 0.1)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sets its own viewport widths');
  await page.addInitScript(() => {
    const w = window as unknown as { shift: number };
    w.shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.shift += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const r of ROUTES) {
      await page.goto(r.path, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('heading', { level: 1, name: r.h1 })).toBeVisible();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as unknown as { shift: number }).shift), `${r.path} at ${width.toString()} px`).toBeLessThan(0.1);
    }
  }
});

// ---- motion ---------------------------------------------------------------------------------------------------------------
test('entry motion is 240ms by default and disabled under prefers-reduced-motion', async ({ page }) => {
  await page.goto('/');
  const normal = await page.locator('.wl-page-header').evaluate((el) => getComputedStyle(el).animationDuration);
  expect(parseFloat(normal)).toBeCloseTo(0.24, 2);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/seasonal');
  const reduced = await page.locator('.wl-page-header').evaluate((el) => getComputedStyle(el).animationDuration);
  expect(parseFloat(reduced)).toBeLessThan(0.001);
});

// ---- offline readiness (docs/ARCHITECTURE.md: static release works offline, no external runtime services) ----------------------------
test('every request across all views stays on the app origin (no CDN, no external fonts, no tracking)', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
  const external: string[] = [];
  page.on('request', (req) => {
    const u = new URL(req.url());
    if (u.protocol.startsWith('http') && u.origin !== origin) external.push(req.url());
  });
  for (const r of ROUTES) await page.goto(r.path);
  expect(external).toEqual([]);
});
