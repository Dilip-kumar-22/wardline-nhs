/**
 * Bundle loading, fail-closed. Order: manifest -> version -> each file fetched, size-checked and SHA-256-verified against
 * the manifest -> strict schema validation -> cross-file integrity. Any failure is a typed BundleError; the UI shows the
 * reason and never falls back to other data (ADR-002). A half-deployed or tampered bundle cannot render.
 */
import { Dataset, type ParsedBundle } from './dataset';
import {
  DATA_FILE_NAMES,
  DefinitionsFile,
  DerivedFile,
  ManifestSchema,
  ObservationsFile,
  ValidationFile,
} from './schema';

export type BundleErrorKind = 'network' | 'integrity' | 'schema' | 'version' | 'unverified';

export class BundleError extends Error {
  readonly kind: BundleErrorKind;
  constructor(kind: BundleErrorKind, message: string) {
    super(message);
    this.name = 'BundleError';
    this.kind = kind;
  }
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export interface LoadOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

async function getBytes(url: string, opts: LoadOptions): Promise<ArrayBuffer> {
  const doFetch = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  let response: Response;
  try {
    response = await doFetch(url, { signal: opts.signal ?? null, cache: 'no-cache' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new BundleError('network', `Could not reach ${url}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) throw new BundleError('network', `${url} returned HTTP ${response.status}`);
  return response.arrayBuffer();
}

function parseJson(bytes: ArrayBuffer, name: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new BundleError('schema', `${name} is not valid UTF-8 JSON`);
  }
}

function schemaError(name: string, issues: readonly { path: PropertyKey[]; message: string }[]): BundleError {
  const first = issues[0];
  return new BundleError('schema', `${name} failed validation${first ? ` at ${first.path.join('.') || '(root)'}: ${first.message}` : ''}`);
}

/** Verify and parse already-fetched file bytes. Pure given its inputs, so it is directly testable. */
export async function parseBundle(manifestBytes: ArrayBuffer, files: Readonly<Record<string, ArrayBuffer>>): Promise<Dataset> {
  const manifestJson = parseJson(manifestBytes, 'manifest.json');
  const versionProbe = (manifestJson as { schema_version?: unknown } | null)?.schema_version;
  if (versionProbe !== '1.0') throw new BundleError('version', `Unsupported bundle schema version ${String(versionProbe)}; this build understands 1.0`);
  const manifestResult = ManifestSchema.safeParse(manifestJson);
  if (!manifestResult.success) throw schemaError('manifest.json', manifestResult.error.issues);
  const manifest = manifestResult.data;
  if (manifest.validation.unexpected_failures.length > 0) {
    throw new BundleError('unverified', `The bundle reports failed validation (${manifest.validation.unexpected_failures.join(', ')}); it will not be shown.`);
  }

  const parsed: Record<string, unknown> = {};
  for (const name of DATA_FILE_NAMES) {
    const entry = manifest.files.find((f) => f.name === name);
    const bytes = files[name];
    if (!entry || !bytes) throw new BundleError('integrity', `${name} is missing from the bundle`);
    if (bytes.byteLength !== entry.bytes) throw new BundleError('integrity', `${name} is ${bytes.byteLength} bytes; the manifest says ${entry.bytes}`);
    const actual = await sha256Hex(bytes);
    if (actual !== entry.sha256) throw new BundleError('integrity', `${name} failed its SHA-256 check (expected ${entry.sha256.slice(0, 12)}…, got ${actual.slice(0, 12)}…)`);
    parsed[name] = parseJson(bytes, name);
  }

  const obs = ObservationsFile.safeParse(parsed['observations.json']);
  if (!obs.success) throw schemaError('observations.json', obs.error.issues);
  const der = DerivedFile.safeParse(parsed['derived.json']);
  if (!der.success) throw schemaError('derived.json', der.error.issues);
  const defs = DefinitionsFile.safeParse(parsed['definitions.json']);
  if (!defs.success) throw schemaError('definitions.json', defs.error.issues);
  const val = ValidationFile.safeParse(parsed['validation.json']);
  if (!val.success) throw schemaError('validation.json', val.error.issues);

  const bundle: ParsedBundle = { manifest, observations: obs.data.rows, derived: der.data.rows, definitions: defs.data, validation: val.data };
  crossCheck(bundle);
  return new Dataset(bundle);
}

/** Integrity between files: row counts, unique ids, consistent source/year, derived inputs that resolve. */
function crossCheck(b: ParsedBundle): void {
  const counts: Record<string, number> = { 'observations.json': b.observations.length, 'derived.json': b.derived.length };
  for (const f of b.manifest.files) {
    const expected = counts[f.name];
    if (expected !== undefined && f.rows !== expected) throw new BundleError('integrity', `${f.name} has ${expected} rows; the manifest says ${String(f.rows)}`);
  }
  const ids = new Set<string>();
  for (const o of b.observations) {
    if (ids.has(o.id)) throw new BundleError('integrity', `duplicate observation id ${o.id}`);
    ids.add(o.id);
  }
  const derivedIds = new Set(b.derived.map((d) => d.id));
  for (const d of b.derived) {
    for (const input of d.inputs) {
      if (!ids.has(input) && !derivedIds.has(input)) throw new BundleError('integrity', `derived ${d.id} cites an input that does not exist: ${input}`);
    }
  }
  if (b.validation.summary.unexpected_failures.length > 0 || b.validation.assertions.some((a) => a.status === 'fail')) {
    throw new BundleError('unverified', 'validation.json contains failed assertions');
  }
  const years = new Set([b.manifest.coverage.fiscal_year, b.definitions.fiscal_year, b.validation.fiscal_year]);
  if (years.size !== 1) throw new BundleError('integrity', 'the bundle files disagree about the fiscal year');
  if (b.manifest.source.source_id !== b.definitions.source_id) throw new BundleError('integrity', 'the bundle files disagree about the source');
}

export async function loadBundle(baseUrl: string, opts: LoadOptions = {}): Promise<Dataset> {
  const base = baseUrl.replace(/\/+$/, '');
  const manifestBytes = await getBytes(`${base}/manifest.json`, opts);
  const files: Record<string, ArrayBuffer> = {};
  await Promise.all(
    DATA_FILE_NAMES.map(async (name) => {
      files[name] = await getBytes(`${base}/${name}`, opts);
    }),
  );
  return parseBundle(manifestBytes, files);
}
