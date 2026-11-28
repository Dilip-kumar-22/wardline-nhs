/** Load the REAL second bundle from public/data/ae and tamper with it in controlled ways. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../../src/data/bundle';
import { rawFile } from './bundle';
import { parseSeries, SERIES_FILES, type SeriesBundle } from '../../src/data/series';

const DIR = path.resolve(process.cwd(), 'public', 'data', 'ae');

function buf(file: string): ArrayBuffer {
  const b = readFileSync(path.join(DIR, file));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}

export interface RawSeries {
  manifest: ArrayBuffer;
  files: Record<string, ArrayBuffer>;
}

export function readSeriesRaw(): RawSeries {
  return { manifest: buf('manifest.json'), files: Object.fromEntries(SERIES_FILES.map((f) => [f, buf(f)])) };
}

export async function loadRealSeries(): Promise<SeriesBundle> {
  const { manifest, files } = readSeriesRaw();
  return parseSeries(manifest, files);
}

const enc = (o: unknown): ArrayBuffer => {
  const u = new TextEncoder().encode(`${JSON.stringify(o)}\n`);
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
};
const dec = (b: ArrayBuffer): unknown => JSON.parse(new TextDecoder().decode(b));

type Json = Record<string, unknown>;
export interface LooseSeries {
  manifest: { files: { name: string; bytes: number; sha256: string }[] } & Json;
  'analysis.json': { matrix: Json[] } & Json;
  'forecast.json': { forecasts: Json[]; selected: string } & Json;
  'observations.json': { rows: Json[] } & Json;
  'validation.json': { assertions: Json[] } & Json;
}

/** Edit the parsed series, then RE-HASH so the manifest still matches: isolates schema and cross-checks from hashing. */
export async function tamperedSeries(edit: (b: LooseSeries) => void): Promise<RawSeries> {
  const raw = readSeriesRaw();
  const parsed = {
    manifest: dec(raw.manifest),
    ...Object.fromEntries(SERIES_FILES.map((f) => [f, dec(rawFile(raw.files, f))])),
  } as unknown as LooseSeries;
  edit(parsed);
  const files: Record<string, ArrayBuffer> = Object.fromEntries(SERIES_FILES.map((f) => [f, enc((parsed as unknown as Json)[f])]));
  for (const entry of parsed.manifest.files) {
    const bytes = rawFile(files, entry.name);
    entry.bytes = bytes.byteLength;
    entry.sha256 = await sha256Hex(bytes);
  }
  return { manifest: enc(parsed.manifest), files };
}
