import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const THEMES = ['editorial', 'sage', 'night', 'blue'] as const;
// Slides chosen to cover every kind of content: text, big numerals, interactive charts, a table-like facts list, notes.
const SLIDES = [1, 4, 6, 8, 9, 11, 12, 13, 14] as const;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  return errors;
}

async function settle(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
  });
}

for (const theme of THEMES) {
  test(`presentation: axe WCAG 2.2 AA on nine slides in ${theme}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'one viewport is enough for the scan');
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((t) => {
      localStorage.setItem('wardline.theme', t);
    }, theme);
    for (const slide of SLIDES) {
      await page.goto(`/present?route=10&slide=${slide}`);
      await settle(page);
      await page.keyboard.press('n'); // notes open: the scan covers them too
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(
        results.violations.map((v) => ({ slide, id: v.id, nodes: v.nodes.map((n) => n.target.join(' ')) })),
        `slide ${slide.toString()} in ${theme}`,
      ).toEqual([]);
    }
  });
}

test('presentation: keyboard navigation, notes and route switching work in the built app', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/present?route=5');
  await settle(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Project introduction');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Assigned problem statement');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Project introduction');
  await page.keyboard.press('n');
  await expect(page.getByRole('complementary', { name: 'Presenter notes' })).toBeVisible();
  await page.getByRole('radio', { name: '10 min' }).click();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '15');
  await page.keyboard.press('End');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Conclusion and future work');
  expect(errors).toEqual([]);
});

for (const width of [1440, 1024, 768, 390, 320] as const) {
  test(`presentation: no horizontal overflow at ${width.toString()}px on a chart slide`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'sets its own viewport widths');
    await page.setViewportSize({ width, height: 800 });
    for (const slide of [8, 9, 13]) {
      await page.goto(`/present?route=10&slide=${slide.toString()}`);
      await settle(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `slide ${slide.toString()} @${width.toString()}px`).toBeLessThanOrEqual(0);
    }
  });
}

// On 2026-11-27 ten of the fifteen slides ran under the control bar on a 1366 x 768 screen.
test('presentation: every slide fits a laptop or projector screen without scrolling', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'sets its own viewport widths');
  test.setTimeout(240_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [width, height] of [[1280, 800], [1366, 768]] as const) {
    await page.setViewportSize({ width, height });
    for (let slide = 1; slide <= 15; slide += 1) {
      await page.goto(`/present?route=10&slide=${slide.toString()}`, { waitUntil: 'networkidle' });
      await settle(page);
      const below = await page.locator('.wl-pres__slide').evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(below, `slide ${slide.toString()} at ${width.toString()} x ${height.toString()}: pixels below the slide`).toBeLessThanOrEqual(2);
    }
  }
});

test('presentation: the Exit link returns to the application', async ({ page }) => {
  await page.goto('/present');
  await settle(page);
  await page.getByRole('link', { name: 'Exit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The rhythm of care.' })).toBeVisible();
});
