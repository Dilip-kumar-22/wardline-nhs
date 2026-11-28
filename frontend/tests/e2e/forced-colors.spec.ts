/**
 * Windows high-contrast ("forced colours"). On 2026-11-27 it hid the current page, the chosen measure and theme, every
 * legend key and the holdout bars of the model comparison. These checks run in a context that forces colours
 * (page.emulateMedia would match the media query without repainting anything) and compare what is painted: a forced
 * background keeps its transparency, so two computed values can differ as text and look identical.
 */
import { expect, test, type Locator } from '@playwright/test';

/** The colour seen where an element is: its background composited over every ancestor's, as [r, g, b]. */
const painted = (l: Locator) =>
  l.first().evaluate((el) => {
    const layers: number[][] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const css = getComputedStyle(node).backgroundColor;
      const n = (css.match(/-?[\d.]+(e-?\d+)?/g) ?? []).map(Number);
      const scale = css.startsWith('color(') ? 255 : 1; // color(srgb r g b / a) is 0..1
      const alpha = n[3] ?? 1;
      if (n.length >= 3 && alpha > 0) layers.push([(n[0] ?? 0) * scale, (n[1] ?? 0) * scale, (n[2] ?? 0) * scale, alpha]);
      if (n.length >= 3 && alpha === 1) break;
    }
    let out = [255, 255, 255];
    for (const [r = 0, g = 0, b = 0, a = 1] of layers.reverse()) {
      const [or = 0, og = 0, ob = 0] = out;
      out = [r * a + or * (1 - a), g * a + og * (1 - a), b * a + ob * (1 - a)];
    }
    return out;
  });

const luminance = (rgb: number[]) => {
  const [r = 0, g = 0, b = 0] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const textColour = (l: Locator) => l.first().evaluate((el) => (getComputedStyle(el).color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number));

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`forced colours, ${colorScheme}`, () => {
    test.use({ contextOptions: { forcedColors: 'active', colorScheme } });
    test.beforeEach(({ isMobile }) => {
      test.skip(isMobile, 'the sidebar and controls are checked at desktop width');
    });

    test('the current page, the chosen measure and the chosen theme stay marked', async ({ page }) => {
      await page.goto('/seasonal');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);

      // WCAG 1.4.11: the marked state differs from the unmarked one by at least 3:1
      for (const [chosen, other] of [
        [".wl-nav__link[aria-current='page']", '.wl-nav__link:not([aria-current])'],
        ['.wl-seg__opt input:checked + span', '.wl-seg__opt input:not(:checked) + span'],
        ['.wl-theme input:checked + .wl-theme__chip', '.wl-theme input:not(:checked) + .wl-theme__chip'],
      ] as const) {
        expect(contrast(await painted(page.locator(chosen)), await painted(page.locator(other))), chosen).toBeGreaterThan(3);
      }
    });

    test('legend keys and the comparison bars are painted, and chart text is readable on its panel', async ({ page }) => {
      await page.goto('/pathways');
      const swatch = page.locator('.wl-legend .wl-swatch--s1').first();
      await expect(swatch).toBeVisible();
      expect(contrast(await painted(swatch), await painted(swatch.locator('..')))).toBeGreaterThan(3);

      await page.goto('/forecast');
      const bar = page.locator(".wl-compare__bar[data-split='holdout']").first();
      await expect(bar).toBeVisible({ timeout: 30_000 });
      expect(contrast(await painted(bar), await painted(bar.locator('..')))).toBeGreaterThan(3);

      const panel = page.locator('.wl-chart').first();
      expect(contrast(await textColour(panel), await painted(panel))).toBeGreaterThan(4.5);
    });
  });
}
