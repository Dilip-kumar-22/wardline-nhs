/** Test helpers: load the REAL generated bundle from public/data/official, and tamper with it in controlled ways. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseBundle, sha256Hex } from '../../src/data/bundle';
import type { Dataset } from '../../src/data/dataset';

const DIR = path.resolve(process.cwd(), 'public', 'data', 'official');
export const DATA_FILES = ['definitions.json', 'derived.json', 'observations.json', 'validation.json'] as const;

export interface RawFiles {
  manifest: ArrayBuffer;
  files: Record<string, ArrayBuffer>;
}

function buf(file: string): ArrayBuffer {
  const b = readFileSync(path.join(DIR, file));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}

export function readRaw(): RawFiles {
  return { manifest: buf('manifest.json'), files: Object.fromEntries(DATA_FILES.map((f) => [f, buf(f)])) };
}

export async function loadRealDataset(): Promise<Dataset> {
  const { manifest, files } = readRaw();
  return parseBundle(manifest, files);
}

const enc = (o: unknown): ArrayBuffer => {
  const u = new TextEncoder().encode(`${JSON.stringify(o)}\n`);
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
};
/** Deliberately loose view of the bundle JSON: tests edit it into shapes the pipeline could never produce. */
export type Row = Record<string, unknown>;
export interface ManifestEntry {
  name: string;
  bytes: number;
  sha256: string;
  rows?: number;
}
export interface ParsedBundle {
  observations: { rows: Row[] } & Row;
  derived: { rows: Row[] } & Row;
  definitions: Row;
  validation: { assertions: Row[] } & Row;
  manifest: { files: ManifestEntry[]; validation: Row } & Row;
}

/** Array element that must exist (the repo enables noUncheckedIndexedAccess; tests should fail loudly, not coerce). */
export function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`test helper: no element at index ${index.toString()}`);
  return item;
}

export function rawFile(files: Record<string, ArrayBuffer>, name: string): ArrayBuffer {
  const file = files[name];
  if (file === undefined) throw new Error(`test helper: ${name} missing from the bundle`);
  return file;
}

const decode = (b: ArrayBuffer): unknown => JSON.parse(new TextDecoder().decode(b));

/** Edit the parsed bundle, then RE-HASH so the manifest still matches: isolates schema rules from integrity rules. */
export async function tampered(edit: (b: ParsedBundle) => void): Promise<RawFiles> {
  const raw = readRaw();
  const parsed: ParsedBundle = {
    observations: decode(rawFile(raw.files, 'observations.json')) as ParsedBundle['observations'],
    derived: decode(rawFile(raw.files, 'derived.json')) as ParsedBundle['derived'],
    definitions: decode(rawFile(raw.files, 'definitions.json')) as ParsedBundle['definitions'],
    validation: decode(rawFile(raw.files, 'validation.json')) as ParsedBundle['validation'],
    manifest: decode(raw.manifest) as ParsedBundle['manifest'],
  };
  edit(parsed);
  const files: Record<string, ArrayBuffer> = {
    'observations.json': enc(parsed.observations),
    'derived.json': enc(parsed.derived),
    'definitions.json': enc(parsed.definitions),
    'validation.json': enc(parsed.validation),
  };
  for (const entry of parsed.manifest.files) {
    const bytes = rawFile(files, entry.name);
    entry.bytes = bytes.byteLength;
    entry.sha256 = await sha256Hex(bytes);
    if (entry.name === 'observations.json') entry.rows = parsed.observations.rows.length;
    if (entry.name === 'derived.json') entry.rows = parsed.derived.rows.length;
  }
  return { manifest: enc(parsed.manifest), files };
}
