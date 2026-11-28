/** The public handbook as GitHub Pages would serve it: <sub-path>/handbook.html over HTTP. */
import { expect, test } from '@playwright/test';
import path from 'node:path';
import { chapterNumbers, handbookSuite } from '../handbook-suite';

const port = process.env.WARDLINE_PAGES_PORT ?? '4175';
const url = `http://localhost:${port}/wardline-nhs/handbook.html`;
const file = path.resolve(import.meta.dirname, '../../public/handbook.html');

handbookSuite({ name: 'public handbook online', file, url, chapters: chapterNumbers([17]), publicEdition: true });

test('public handbook online: the application links to it', async ({ page }) => {
  await page.goto('./');
  const link = page.getByRole('link', { name: /handbook/i }).first();
  await expect(link).toHaveAttribute('href', '/wardline-nhs/handbook.html');
});
