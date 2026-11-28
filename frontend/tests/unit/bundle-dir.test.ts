// @vitest-environment node
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const EXPECTED: Record<string, string[]> = {
  official: ['definitions.json', 'derived.json', 'manifest.json', 'observations.json', 'validation.json'],
  ae: ['analysis.json', 'forecast.json', 'manifest.json', 'observations.json', 'validation.json'],
};
const dirs = Object.keys(EXPECTED).flatMap((name) => ['public', 'dist'].map((root) => [name, path.resolve(process.cwd(), root, 'data', name)] as const));

describe('each published data directory holds exactly its bundle', () => {
  it.each(dirs)('%s %s', (name, dir) => {
    if (!existsSync(dir)) return; // dist only exists after a build
    // The inventory check includes hidden entries.
    expect(readdirSync(dir).sort()).toEqual(EXPECTED[name]);
  });
});
