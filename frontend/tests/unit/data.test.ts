// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { BundleError, loadBundle, parseBundle } from '../../src/data/bundle';
import { at, loadRealDataset, rawFile, readRaw, tampered, type ParsedBundle, type Row } from '../helpers/bundle';

const expectKind = async (promise: Promise<unknown>, kind: BundleError['kind'], match?: RegExp) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(BundleError);
  expect((error as BundleError).kind).toBe(kind);
  if (match) expect((error as BundleError).message).toMatch(match);
};

describe('the real generated bundle', () => {
  it('parses, verifies and exposes the documented counts', async () => {
    const ds = await loadRealDataset();
    expect(ds.manifest.dataset_id).toBe('wardline-official-2025-26-annual-summary-tables');
    expect(ds.manifest.mode).toBe('official_final');
    expect(ds.manifest.release_status_verified).toBe(false);
    expect(ds.observations).toHaveLength(378);
    expect(ds.derived).toHaveLength(343);
    expect(ds.fiscalYear).toBe('2025-26');
    expect(ds.months).toHaveLength(12);
    expect(ds.validation.summary.unexpected_failures).toEqual([]);
    expect(ds.validation.summary.documented_source_gaps).toBe(4);
  });

  it('selectors return exactly the hand-typed source figures', async () => {
    const ds = await loadRealDataset();
    const fae = ds.one({ table: 'ST1', measure: 'FAE', dimension: 'total', period: '2025-26', unit: 'count' });
    expect(fae.value).toBe(18_466_126);
    expect(fae.src).toEqual({ sheet: 'Summary table 1', cell: 'C22', row_label: '2025-26', col_label: 'FAEs' });
    expect(ds.one({ table: 'ST3', measure: 'FAE', dimension: 'total', period: '2026-02' }).value).toBe(1_441_869);
    expect(ds.oneDerived({ kind: 'yoy_change_abs', measure: 'FAE', dimension: 'total', period: '2025-26' }).value).toBe(-2730);
    expect(ds.find({ table: 'ST3', period_type: 'month', dimension: 'admission_method', categories: { admission_method: 'other' } })).toHaveLength(12);
  });

  it('one() refuses to guess when a filter is ambiguous or empty', async () => {
    const ds = await loadRealDataset();
    expect(() => ds.one({ table: 'ST3' })).toThrow(/found \d+/);
    expect(() => ds.one({ table: 'ST3', period: '1999-01' })).toThrow(/found 0/);
  });

  it('every displayed value can be traced: each observation has a source cell, each derived row has resolvable inputs', async () => {
    const ds = await loadRealDataset();
    expect(ds.observations.every((o) => o.src.sheet.startsWith('Summary table') && /^[A-Z]+\d+$/.test(o.src.cell))).toBe(true);
    for (const d of ds.derived) for (const i of d.inputs) expect(ds.observation(i) ?? ds.derivedRow(i)).toBeDefined();
  });
});

describe('integrity: a bundle that does not match its manifest never loads', () => {
  it('rejects a single flipped byte (SHA-256)', async () => {
    const { manifest, files } = readRaw();
    const bytes = new Uint8Array(rawFile(files, 'observations.json').slice(0));
    bytes[200] = (bytes[200] ?? 0) ^ 0xff;
    await expectKind(parseBundle(manifest, { ...files, 'observations.json': bytes.buffer }), 'integrity', /SHA-256/);
  });

  it('rejects a truncated file (size)', async () => {
    const { manifest, files } = readRaw();
    await expectKind(parseBundle(manifest, { ...files, 'derived.json': rawFile(files, 'derived.json').slice(0, 1000) }), 'integrity', /bytes/);
  });

  it('rejects a missing file', async () => {
    const { manifest, files } = readRaw();
    const rest = Object.fromEntries(Object.entries(files).filter(([name]) => name !== 'validation.json'));
    await expectKind(parseBundle(manifest, rest), 'integrity', /missing/);
  });

  it('rejects an unsupported schema version', async () => {
    const raw = await tampered(({ manifest }) => {
      manifest.schema_version = '2.0';
    });
    await expectKind(parseBundle(raw.manifest, raw.files), 'version', /2\.0/);
  });

  it('rejects a manifest that reports unexpected validation failures', async () => {
    const raw = await tampered(({ manifest }) => {
      manifest.validation.unexpected_failures = ['R01-total'];
    });
    await expectKind(parseBundle(raw.manifest, raw.files), 'unverified');
  });

  it('rejects garbage that is not JSON', async () => {
    const raw = readRaw();
    await expectKind(parseBundle(new TextEncoder().encode('not json').buffer, raw.files), 'schema', /JSON/);
  });
});

describe('contract: rows the pipeline could never produce are refused (hashes re-computed so only the schema decides)', () => {
  const obs = (b: ParsedBundle, i = 0): Row => at(b.observations.rows, i);
  const der = (b: ParsedBundle, i = 0): Row => at(b.derived.rows, i);
  const cases: [string, (b: ParsedBundle) => void, BundleError['kind'], RegExp][] = [
    ['an observed value must not be negative', (b) => { Object.assign(obs(b), { status: 'observed', value: -1 }); }, 'schema', /non-negative/],
    ['a missing cell must not carry zero', (b) => { Object.assign(obs(b), { status: 'missing', value: 0 }); }, 'schema', /never zero/],
    ['an unknown measure', (b) => { obs(b).measure = 'PATIENTS'; }, 'schema', /measure/],
    ['an unexpected field', (b) => { obs(b).patient_id = 7; }, 'schema', /patient_id|Unrecognized|unrecognized/],
    ['a month row with a fiscal-year period', (b) => { Object.assign(obs(b), { period_type: 'month', period: '2025-26' }); }, 'schema', /does not match period_type/],
    ['a derived value with no value but computed status', (b) => { Object.assign(der(b), { status: 'computed', value: null }); }, 'schema', /exactly when computed/],
    ['a derived row citing an input that does not exist', (b) => { der(b).inputs = ['ST9|nope']; }, 'integrity', /does not exist/],
    ['a duplicate observation id', (b) => { obs(b, 1).id = obs(b).id; }, 'integrity', /duplicate/],
    ['a failed assertion inside validation.json', (b) => { at(b.validation.assertions, 0).status = 'fail'; }, 'unverified', /failed/],
    ['files that disagree about the fiscal year', (b) => { b.definitions.fiscal_year = '2024-25'; }, 'integrity', /fiscal year/],
  ];
  it.each(cases)('%s', async (_label, edit, kind, match) => {
    const raw = await tampered(edit);
    await expectKind(parseBundle(raw.manifest, raw.files), kind, match);
  });

  it('reports a row-count mismatch against the manifest', async () => {
    const raw = await tampered(({ observations, manifest }) => {
      observations.rows.pop();
      const entry = manifest.files.find((f) => f.name === 'observations.json');
      if (entry) entry.rows = 378; // lies about the count
    });
    // tampered() recomputes rows; force the lie after hashing by editing the manifest bytes directly
    const m = JSON.parse(new TextDecoder().decode(raw.manifest)) as ParsedBundle['manifest'];
    const lie = m.files.find((f) => f.name === 'observations.json');
    if (lie) lie.rows = 378;
    const bytes = new TextEncoder().encode(JSON.stringify(m));
    await expectKind(parseBundle(bytes.buffer, raw.files), 'integrity', /rows/);
  });
});

describe('loadBundle (network)', () => {
  const serve = (overrides: Record<string, () => Response> = {}): typeof fetch => {
    const raw = readRaw();
    const bytes: Record<string, ArrayBuffer> = { 'manifest.json': raw.manifest, ...raw.files };
    return ((input: RequestInfo | URL) => {
      const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const name = href.split('/').pop() ?? '';
      const override = overrides[name];
      if (override) return Promise.resolve(override());
      const body = bytes[name];
      return Promise.resolve(body ? new Response(body, { status: 200 }) : new Response('', { status: 404 }));
    });
  };

  it('loads and verifies from a base URL', async () => {
    const ds = await loadBundle('/data/official/', { fetchImpl: serve() });
    expect(ds.observations).toHaveLength(378);
  });

  it('turns a network failure into a typed error, not a blank screen', async () => {
    const failing = (() => Promise.reject(new TypeError('Failed to fetch'))) as typeof fetch;
    await expectKind(loadBundle('/x', { fetchImpl: failing }), 'network', /Failed to fetch/);
  });

  it('turns an HTTP error into a typed error', async () => {
    await expectKind(loadBundle('/x', { fetchImpl: serve({ 'derived.json': () => new Response('', { status: 503 }) }) }), 'network', /503/);
  });

  it('propagates an abort instead of reporting a bundle error', async () => {
    const controller = new AbortController();
    const aborting = (() => Promise.reject(new DOMException('aborted', 'AbortError'))) as typeof fetch;
    controller.abort();
    await expect(loadBundle('/x', { fetchImpl: aborting, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
