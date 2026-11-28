import { readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Vite copies public files verbatim. Keep hidden filesystem entries out of the two
 * published data directories. The data-directory test checks their complete inventories.
 */
let outDir = path.resolve(import.meta.dirname, 'dist');
const cleanDataOutput: Plugin = {
  name: 'wardline-clean-data-output',
  apply: 'build',
  configResolved(config) {
    outDir = path.resolve(config.root, config.build.outDir);
  },
  closeBundle() {
    for (const bundle of ['official', 'ae']) {
      const directory = path.join(outDir, 'data', bundle);
      for (const entry of readdirSync(directory)) {
        if (entry.startsWith('.')) rmSync(path.join(directory, entry), { recursive: true, force: true });
      }
    }
  },
};

/**
 * The built application redistributes libraries (MIT, ISC) and fonts (SIL OFL 1.1) whose licences require their text to
 * travel with every copy; the minified bundle carries none of it. This writes one file into the build from the licence file
 * of every non-development package in the lock file, and stops the build if one has no licence file.
 */
const thirdPartyLicences: Plugin = {
  name: 'wardline-third-party-licences',
  apply: 'build',
  generateBundle() {
    const lock = JSON.parse(readFileSync(path.resolve(import.meta.dirname, 'package-lock.json'), 'utf8')) as {
      packages: Record<string, { version?: string; license?: string; dev?: boolean }>;
    };
    const sections = Object.entries(lock.packages)
      .filter(([key, entry]) => key !== '' && !entry.dev)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => {
        const folder = path.resolve(import.meta.dirname, key);
        const files = readdirSync(folder).filter((f) => /^(licen[cs]e|copying|notice)(\.|$)/i.test(f)).sort();
        if (files.length === 0) throw new Error(`no licence file for ${key}`);
        const text = files.map((f) => readFileSync(path.join(folder, f), 'utf8').replace(/\r\n/g, '\n').trim()).join('\n\n');
        return `${'='.repeat(72)}\n${key.replace(/^.*node_modules\//, '')} ${entry.version ?? ''} (${entry.license ?? 'see below'})\n${'='.repeat(72)}\n\n${text}\n`;
      });
    this.emitFile({
      type: 'asset',
      fileName: 'third-party-licences.txt',
      source: `Licences of the libraries and fonts distributed with this application.\n\n${sections.join('\n')}`,
    });
  },
};

// Static site: no backend, no external runtime services. Data is versioned JSON generated offline (docs/ARCHITECTURE.md).
export default defineConfig({
  // a project site is served from a sub-path (WARDLINE_BASE=/wardline-nhs/) and needs hash routes (WARDLINE_ROUTER=hash)
  base: process.env.WARDLINE_BASE ?? '/',
  define: { 'import.meta.env.VITE_ROUTER': JSON.stringify(process.env.WARDLINE_ROUTER ?? 'browser') },
  plugins: [react(), cleanDataOutput, thirdPartyLicences],
  build: {
    target: 'es2023',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    css: false,
  },
});
