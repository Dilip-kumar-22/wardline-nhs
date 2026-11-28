/**
 * The skip link on the GitHub Pages build (sub-path, hash routes). A plain `href="#main"` would replace the route held in
 * the address fragment, so activating it must move focus without touching the address or the history.
 */
import { expect, test, type Page } from '@playwright/test';

const ROUTES: readonly [hash: string, heading: RegExp][] = [
  ['', /rhythm of care/i],
  ['#/seasonal', /seasonal atlas/i],
  ['#/emergency', /emergency demand/i],
  ['#/forecast', /forecast lab/i],
  ['#/methodology', /how the research works/i],
];

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  return errors;
}

async function loaded(page: Page, heading: RegExp): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await expect(page.getByText(/Loading (verified data|the monthly)/)).toHaveCount(0);
}

const skipLink = (page: Page) => page.getByRole('link', { name: 'Skip to main content' });

for (const [hash, heading] of ROUTES) {
  for (const width of [1440, 390] as const) {
    test(`skip link on ${hash || 'the home route'} at ${width.toString()}px: focus moves to the content, route and history stay`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`./${hash}`);
      await loaded(page, heading);
      const address = page.url();
      const entries = await page.evaluate(() => history.length);

      await page.keyboard.press('Tab');
      await expect(skipLink(page)).toBeFocused();
      await expect(skipLink(page)).toBeInViewport();
      await page.keyboard.press('Enter');

      await expect(page.locator('main#main')).toBeFocused();
      await expect(page.locator('main#main')).toBeInViewport();
      expect(page.url()).toBe(address);
      expect(await page.evaluate(() => history.length), 'no history entry is added').toBe(entries);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByRole('heading', { name: /page not found/i })).toHaveCount(0);

      // the next Tab stop is inside the content, not back in the navigation
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.querySelector('main#main')?.contains(document.activeElement))).toBe(true);

      await page.reload();
      await loaded(page, heading);
      expect(errors).toEqual([]);
    });
  }
}

test('skip link from a scrolled page brings the content back into view and leaves Back and Forward working', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await loaded(page, /rhythm of care/i);
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: /Seasonal/ }).click();
  await loaded(page, /seasonal atlas/i);
  // scrolled by script, not by the mouse wheel: the wheel's smooth-scroll animation keeps running while the page sits at
  // the bottom and drifts it again after the skip, which made this test flaky
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500);

  await skipLink(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
  // the content starts at the top of the window (fractional layout leaves it within 2 px), heading in view
  await expect.poll(() => page.evaluate(() => Math.abs(document.querySelector('main#main')?.getBoundingClientRect().top ?? 999))).toBeLessThanOrEqual(2);
  await expect(page.getByRole('heading', { level: 1, name: /seasonal atlas/i })).toBeInViewport();

  await page.goBack();
  await loaded(page, /rhythm of care/i);
  await page.goForward();
  await loaded(page, /seasonal atlas/i);
  expect(errors).toEqual([]);
});

test('skip link also works with a pointer, without changing the route', async ({ page }) => {
  await page.goto('./#/patients');
  await loaded(page, /who receives care/i);
  const address = page.url();
  await skipLink(page).focus(); // the link is off screen until it has focus
  await skipLink(page).click();
  await expect(page.locator('main#main')).toBeFocused();
  expect(page.url()).toBe(address);
});
