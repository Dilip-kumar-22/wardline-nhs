/**
 * The checks every edition of the handbook must pass, wherever it is opened from: as a file on disk (offline, how a
 * student opens it) or over HTTP from the GitHub Pages sub-path.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { handbookPrivacyFindings } from './handbook-privacy';

export interface HandbookTarget {
  /** Shown in the test names. */
  readonly name: string;
  /** The generated HTML on disk. */
  readonly file: string;
  /** Where the browser opens it. */
  readonly url: string;
  /** Chapter numbers the edition contains. */
  readonly chapters: readonly number[];
  readonly publicEdition: boolean;
}

export const chapterNumbers = (without: readonly number[] = []): number[] => Array.from({ length: 19 }, (_, i) => i + 1).filter((n) => !without.includes(n));

export function handbookSuite(target: HandbookTarget): void {
  const { name, url } = target;
  const wide = { width: 1440, height: 900 };
  const online = url.startsWith('http');

  /** The document as this target delivers it: the bytes on disk, or what the server answers. */
  async function delivered(request: APIRequestContext): Promise<string> {
    if (!online) {
      expect(existsSync(target.file), `${target.file} is missing from the distribution`).toBe(true);
      return readFileSync(target.file, 'utf8');
    }
    const response = await request.get(url);
    expect(response.status()).toBe(200);
    return response.text();
  }

  async function open(page: Page, viewport = wide) {
    const errors: string[] = [];
    const requests: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });
    page.on('request', (r) => {
      if (!r.url().startsWith('data:')) requests.push(r.url());
    });
    await page.setViewportSize(viewport);
    await page.goto(url);
    await expect(page.locator('.interactive h4').first()).toBeVisible();
    return { errors, requests };
  }

  test(`${name}: the document is there and is the built edition`, async ({ request }) => {
    expect(await delivered(request)).toBe(readFileSync(target.file, 'utf8'));
  });

  test(`${name}: opens with its ${target.chapters.length.toString()} chapters, no error and no request but the document itself`, async ({ page }) => {
    const { errors, requests } = await open(page);
    const numbers = await page.locator('section.chapter').evaluateAll((sections) => sections.map((s) => Number(s.getAttribute('data-chapter'))));
    expect(numbers).toEqual(target.chapters);
    expect(await page.locator('.qa').count()).toBeGreaterThanOrEqual(100);
    await page.waitForTimeout(500); // anything the document would fetch later has had time to start
    expect(errors).toEqual([]);
    expect(requests, 'the handbook must be self-contained').toEqual([url]);
  });

  test(`${name}: the contents list leads to the chapter`, async ({ page }) => {
    await open(page);
    const last = target.chapters.at(-1) ?? 19;
    const link = page.getByRole('navigation', { name: 'Contents' }).locator(`a[href="#chapter-${String(last).padStart(2, '0')}"]`);
    await link.click();
    await expect(page.locator(`#chapter-${String(last).padStart(2, '0')}`)).toBeInViewport();
  });

  test(`${name}: on a phone the contents open from the button and lead to the chapter`, async ({ page }) => {
    const { errors } = await open(page, { width: 390, height: 844 });
    const button = page.getByRole('button', { name: 'Contents' });
    const contents = page.getByRole('navigation', { name: 'Contents' });
    await expect(contents).toBeHidden();
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await contents.locator('a[href="#chapter-02"]').click();
    await expect(page.locator('#chapter-02')).toBeInViewport();
    expect(errors).toEqual([]);
  });

  test(`${name}: keyboard alone searches, follows a result and practises a viva question`, async ({ page }) => {
    await open(page);
    const search = page.getByLabel('Search the handbook');
    await search.focus();
    await page.keyboard.type('wape');
    await expect(page.locator('#qcount')).toContainText('sections match');
    const first = page.locator('#results a').first();
    const href = (await first.getAttribute('href')) ?? '#none';
    await page.keyboard.press('Tab');
    await expect(first).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator(href)).toBeInViewport();

    const viva = page.locator('[data-block="viva"]');
    await viva.getByRole('button', { name: 'Show answer' }).focus();
    await page.keyboard.press('Enter');
    const known = viva.getByRole('button', { name: 'I could answer this' });
    await expect(known).toBeVisible();
    await known.focus();
    await page.keyboard.press('Enter');
    await expect(viva).toContainText('Known 1');
  });

  test(`${name}: every demonstration block is interactive`, async ({ page }) => {
    await open(page);
    const blocks = await page.locator('[data-block]').evaluateAll((nodes) => nodes.map((n) => ({ block: n.getAttribute('data-block'), live: n.querySelector('h4, table, input, button, select') !== null })));
    expect(blocks.length).toBeGreaterThan(5);
    // the coordinate map is a written design note: there is no 3D view to demonstrate
    expect(blocks.filter((b) => !b.live && b.block !== 'coordinate-map')).toEqual([]);
  });

  test(`${name}: the monthly-versus-daily demonstration recomputes from the data`, async ({ page }) => {
    await open(page);
    const demo = page.locator('[data-block="monthly-daily"]').first();
    await expect(demo).toContainText('1,441,869 ÷ 28 days = 51,495 a day');
    await expect(demo).toContainText('1,478,453 ÷ 31 days = 47,692 a day');
    await expect(demo).toContainText('Month length reverses the order');
  });

  test(`${name}: the forecast-error demonstration matches the verified calculation and responds to edits`, async ({ page }) => {
    await open(page);
    const demo = page.locator('[data-block="forecast-error"]').first();
    await expect(demo).toContainText('MAE = mean(|error|) = 85,829');
    await expect(demo).toContainText('RMSE = √ mean(error²) = 98,026');
    await expect(demo).toContainText('WAPE = Σ|error| ÷ Σactual = 5.60%');
    await demo.getByLabel(/^Prediction for/).first().fill('0');
    await expect(demo).not.toContainText('MAE = mean(|error|) = 85,829');
  });

  test(`${name}: the observation explorer traces a row to its workbook cell`, async ({ page }) => {
    await open(page);
    const introduction = page.locator('section[data-chapter="04"] > p').first();
    await expect(introduction).toContainText('The Data inspector covers the hospital episode (HES) bundle');
    await expect(introduction).toContainText('Emergency-series observations record their source cells in the separate A&E bundle');
    const box = page.locator('[data-block="explorer"]');
    await expect(box).toContainText('378 of 378 rows');
    await box.getByLabel('Search').fill('fiscal_year:2025-26');
    await box.getByRole('button', { name: /^Trace/ }).first().click();
    await expect(box.locator('.callout')).toContainText('Workbook cell');
  });

  test(`${name}: code blocks have copy buttons`, async ({ page }) => {
    await open(page);
    expect(await page.locator('pre .copy').count()).toBeGreaterThan(5);
  });

  for (const width of [1440, 1024, 768, 390, 320] as const) {
    test(`${name}: no horizontal overflow at ${width.toString()}px`, async ({ page }) => {
      await open(page, { width, height: 800 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  for (const [label, viewport] of [['desktop', wide], ['phone', { width: 390, height: 844 }]] as const) {
    test(`${name}: automated accessibility scan (WCAG 2.2 AA rules), ${label}`, async ({ page }) => {
      test.setTimeout(120_000);
      await open(page, viewport);
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(results.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 4).map((n) => n.target.join(' ')) }))).toEqual([]);
    });
  }

  test(`${name}: the embedded fonts carry their licence`, async ({ request }) => {
    const html = await delivered(request);
    expect(html).toContain('The Anton Project Authors');
    expect(html).toContain('Archivo Project Authors');
    expect(html).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });

  if (target.publicEdition) {
    test(`${name}: carries no private course material`, async ({ request }) => {
      const html = await delivered(request);
      expect(handbookPrivacyFindings(html)).toEqual([]);
    });
  }
}
