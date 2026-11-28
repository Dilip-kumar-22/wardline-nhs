/**
 * The second data bundle (ADR-020): monthly emergency admissions from the NHS England A&E collection. Same fail-closed
 * rules as the HES bundle: manifest, size and SHA-256 per file, strict schema, then cross-file checks. It is never merged
 * with the HES observations; it has its own type so no selector can mix the two.
 */
import { z } from 'zod';
import { BundleError, sha256Hex, type LoadOptions } from './bundle';

export const SERIES_FILES = ['analysis.json', 'forecast.json', 'observations.json', 'validation.json'] as const;
export const SERIES_MEASURES = ['EA_TOTAL', 'EA_VIA_AE', 'EA_OTHER', 'EA_VIA_T1', 'EA_VIA_T2', 'EA_VIA_T34'] as const;
export type SeriesMeasure = (typeof SERIES_MEASURES)[number];

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const month = z.string().regex(MONTH);
const sha = z.string().regex(/^[0-9A-F]{64}$/);
const head = { schema_version: z.literal('1.1'), source_id: z.string().min(1), kind: z.literal('emergency-admissions-monthly') };

const Manifest = z.strictObject({
  schema_version: z.literal('1.1'),
  kind: z.literal('emergency-admissions-monthly'),
  dataset_id: z.string(),
  generated_at: z.string(),
  parser_version: z.string(),
  source: z.strictObject({
    source_id: z.string(),
    publication_title: z.string(),
    publisher: z.string(),
    release_date: z.string(),
    filename: z.string(),
    sha256: sha,
    bytes: z.number().int().positive(),
    attachment_url: z.string(),
    publication_url: z.string(),
    accessed_utc: z.string(),
    licence: z.string(),
    licence_url: z.string(),
    geography: z.string(),
  }),
  coverage: z.strictObject({
    from: month,
    to: month,
    months: z.number().int().positive(),
    estimated_months_excluded: z.number().int().nonnegative(),
    complete_fiscal_years: z.array(z.string()),
    measure: z.literal('EA_TOTAL'),
  }),
  definitions: z.record(z.enum(SERIES_MEASURES), z.strictObject({ name: z.string(), gloss: z.string() })),
  limitations: z.array(z.string()).min(1),
  validation: z.strictObject({ assertions: z.number().int(), hold: z.number().int() }),
  files: z.array(z.strictObject({ name: z.string(), sha256: sha, bytes: z.number().int().positive() })),
});

const Observation = z.strictObject({
  id: z.string().startsWith('AE|'),
  measure: z.enum(SERIES_MEASURES),
  period: month,
  days: z.number().int().min(28).max(31),
  value: z.number().int().nonnegative(),
  status: z.literal('reported'),
  unit: z.literal('count'),
  src: z.strictObject({ sheet: z.string(), cell: z.string().regex(/^[A-Z]\d{1,4}$/), col_label: z.string() }),
});

const Observations = z.strictObject({ ...head, rows: z.array(Observation) });

const Profile = z.strictObject({ month: z.number().int().min(1).max(12), years: z.number().int(), mean: z.number(), min: z.number(), max: z.number(), years_above_1: z.number().int() });

const Analysis = z.strictObject({
  ...head,
  measure: z.literal('EA_TOTAL'),
  method: z.string().min(1),
  disruption_window: z.tuple([month, month]),
  primary_years: z.array(z.string()).min(1),
  all_complete_years: z.array(z.string()),
  fiscal_years: z.array(z.strictObject({ fiscal_year: z.string(), months: z.number().int(), complete: z.boolean(), comparable: z.boolean(), disrupted: z.boolean(), affected: z.boolean(), total: z.number(), per_day: z.number() })),
  matrix: z.array(z.strictObject({ period: month, fiscal_year: z.string(), month: z.number().int(), count: z.number(), per_day: z.number(), trend: z.number().positive().nullable(), index: z.number().nullable(), disrupted: z.boolean(), affected: z.boolean() })),
  month_profile: z.array(Profile).length(12),
  month_profile_all_years: z.array(Profile).length(12),
  extremes: z.strictObject({ peak_month_counts: z.record(z.string(), z.number()), trough_month_counts: z.record(z.string(), z.number()) }),
  seasons: z.array(z.strictObject({ season_year: z.number().int(), season: z.enum(['DJF', 'MAM', 'JJA', 'SON']), months: z.array(month), complete: z.boolean(), disrupted: z.boolean(), affected: z.boolean(), total: z.number(), per_day: z.number(), index: z.number().nullable() })),
  season_profile: z.array(z.strictObject({ season: z.enum(['DJF', 'MAM', 'JJA', 'SON']), years: z.number().int(), mean: z.number(), min: z.number(), max: z.number(), years_above_1: z.number().int() })),
  year_on_year: z.array(z.strictObject({ period: month, count_pct: z.number(), per_day_pct: z.number(), disrupted: z.boolean() })),
});

const Metric = z.strictObject({ n: z.number().int(), mae: z.number(), rmse: z.number(), wape_pct: z.number(), mase: z.number(), mean_error: z.number() });
const ScoreTable = z.strictObject({ pooled: Metric, by_horizon: z.record(z.enum(['1', '2', '3']), Metric) });
const ForecastRow = z.strictObject({ model: z.string(), split: z.enum(['development', 'holdout']), origin: month, horizon: z.number().int().min(1).max(3), target: month, actual: z.number(), forecast: z.number() });

const Forecast = z.strictObject({
  ...head,
  measure: z.literal('EA_TOTAL'),
  protocol: z.string(),
  protocol_sha256: sha,
  horizons: z.array(z.number()),
  development: z.strictObject({ origins: z.tuple([month, month]), n_origins: z.number().int() }),
  holdout: z.strictObject({ origins: z.tuple([month, month]), n_origins: z.number().int() }),
  candidates: z.array(z.strictObject({ id: z.string(), name: z.string(), description: z.string() })),
  mase_scale: z.number(),
  development_score: z.record(z.string(), z.number()),
  selected: z.string(),
  scores: z.record(z.string(), z.strictObject({ development: ScoreTable, holdout: ScoreTable, params_at_last_origin: z.record(z.string(), z.union([z.number(), z.string()])) })),
  forecasts: z.array(ForecastRow),
  error_range: z.strictObject({
    quantiles: z.tuple([z.number(), z.number()]),
    by_horizon: z.record(z.enum(['1', '2', '3']), z.strictObject({ low: z.number(), high: z.number(), holdout_covered: z.number().int(), holdout_n: z.number().int() })),
    holdout_covered: z.number().int(),
    holdout_n: z.number().int(),
    meaning: z.string(),
  }),
  forward: z.strictObject({
    origin: month,
    model: z.string(),
    params: z.record(z.string(), z.union([z.number(), z.string()])),
    values: z.array(z.strictObject({ target: month, horizon: z.number().int(), forecast: z.number(), range_low: z.number(), range_high: z.number() })),
    baseline_values: z.array(z.strictObject({ target: month, horizon: z.number().int(), forecast: z.number() })),
    preferred: z.string(),
  }),
});

const Validation = z.strictObject({ ...head, assertions: z.array(z.strictObject({ id: z.string(), status: z.enum(['holds', 'fails']), detail: z.string() })) });

export type SeriesManifest = z.infer<typeof Manifest>;
export type SeriesObservation = z.infer<typeof Observation>;
export type SeriesAnalysis = z.infer<typeof Analysis>;
export type SeriesForecast = z.infer<typeof Forecast>;

export interface SeriesBundle {
  manifest: SeriesManifest;
  observations: readonly SeriesObservation[];
  analysis: SeriesAnalysis;
  forecast: SeriesForecast;
  validation: z.infer<typeof Validation>;
}

function parse<T>(schema: z.ZodType<T>, value: unknown, name: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const first = result.error.issues[0];
  throw new BundleError('schema', `${name} failed validation${first ? ` at ${first.path.join('.') || '(root)'}: ${first.message}` : ''}`);
}

function json(bytes: ArrayBuffer, name: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new BundleError('schema', `${name} is not valid UTF-8 JSON`);
  }
}

/** Integrity between files: the analysis and forecast must quote the observations, not numbers of their own. */
function crossCheck(b: SeriesBundle): void {
  if (b.validation.assertions.some((a) => a.status === 'fails')) throw new BundleError('unverified', 'the series bundle reports a failed check');
  const totals = new Map<string, number>();
  const ids = new Set<string>();
  for (const o of b.observations) {
    if (ids.has(o.id)) throw new BundleError('integrity', `duplicate observation id ${o.id}`);
    ids.add(o.id);
    if (o.measure === 'EA_TOTAL') totals.set(o.period, o.value);
  }
  if (totals.size !== b.manifest.coverage.months) throw new BundleError('integrity', 'the number of months does not match the manifest');
  for (const row of b.analysis.matrix) {
    if (totals.get(row.period) !== row.count) throw new BundleError('integrity', `analysis quotes ${row.period} differently from the observations`);
    const fits = row.index === null ? row.trend === null : row.trend !== null && Math.abs(row.index - row.per_day / row.trend) < 0.001;
    if (!fits) throw new BundleError('integrity', `the seasonal index of ${row.period} does not match its trend`);
  }
  for (const row of b.forecast.forecasts) {
    if (totals.get(row.target) !== row.actual) throw new BundleError('integrity', `forecast actual for ${row.target} differs from the observations`);
  }
  if (!b.forecast.candidates.some((c) => c.id === b.forecast.selected)) throw new BundleError('integrity', 'the selected model is not a candidate');
  const sources = new Set([b.manifest.source.source_id, b.analysis.source_id, b.forecast.source_id, b.validation.source_id]);
  if (sources.size !== 1) throw new BundleError('integrity', 'the series files disagree about the source');
}

export async function parseSeries(manifestBytes: ArrayBuffer, files: Readonly<Record<string, ArrayBuffer>>): Promise<SeriesBundle> {
  const manifestJson = json(manifestBytes, 'manifest.json');
  const version = (manifestJson as { schema_version?: unknown } | null)?.schema_version;
  if (version !== '1.1') throw new BundleError('version', `Unsupported series schema version ${String(version)}`);
  const manifest = parse(Manifest, manifestJson, 'manifest.json');
  const parsed: Record<string, unknown> = {};
  for (const name of SERIES_FILES) {
    const entry = manifest.files.find((f) => f.name === name);
    const bytes = files[name];
    if (!entry || !bytes) throw new BundleError('integrity', `${name} is missing from the series bundle`);
    if (bytes.byteLength !== entry.bytes) throw new BundleError('integrity', `${name} is ${bytes.byteLength} bytes; the manifest says ${entry.bytes}`);
    const actual = await sha256Hex(bytes);
    if (actual !== entry.sha256) throw new BundleError('integrity', `${name} failed its SHA-256 check`);
    parsed[name] = json(bytes, name);
  }
  const bundle: SeriesBundle = {
    manifest,
    observations: parse(Observations, parsed['observations.json'], 'observations.json').rows,
    analysis: parse(Analysis, parsed['analysis.json'], 'analysis.json'),
    forecast: parse(Forecast, parsed['forecast.json'], 'forecast.json'),
    validation: parse(Validation, parsed['validation.json'], 'validation.json'),
  };
  crossCheck(bundle);
  return bundle;
}

export async function loadSeries(baseUrl: string, opts: LoadOptions = {}): Promise<SeriesBundle> {
  const base = baseUrl.replace(/\/+$/, '');
  const doFetch = opts.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const get = async (name: string): Promise<ArrayBuffer> => {
    let response: Response;
    try {
      response = await doFetch(`${base}/${name}`, { signal: opts.signal ?? null, cache: 'no-cache' });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new BundleError('network', `Could not reach ${base}/${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!response.ok) throw new BundleError('network', `${base}/${name} returned HTTP ${response.status}`);
    return response.arrayBuffer();
  };
  const manifestBytes = await get('manifest.json');
  const files: Record<string, ArrayBuffer> = {};
  await Promise.all(
    SERIES_FILES.map(async (name) => {
      files[name] = await get(name);
    }),
  );
  return parseSeries(manifestBytes, files);
}
