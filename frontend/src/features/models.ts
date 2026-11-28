/**
 * View-models: pure functions that SHAPE the verified bundle for charts. They find rows and arrange them; they never
 * compute analytics (the pipeline did, with formula and inputs). Every datum carries the id of the observation or
 * derived row it came from, so any number on screen traces back to a workbook cell.
 */
import type { Dataset } from '../data/dataset';
import type { Derived, Observation } from '../data/schema';

const num = (o: Observation | undefined): number | null => (o?.status === 'observed' ? o.value : null);

export interface MonthDatum {
  month: string; // ISO YYYY-MM
  count: number | null;
  days: number | null;
  perDay: number | null;
  rankCount: number | null; // 1 = highest
  rankPerDay: number | null;
  obsId: string;
  rateId: string | null;
  src: string; // "Summary table 3!B13"
}

export interface Rhythm {
  months: MonthDatum[];
  meanPerDay: Derived | null;
  /** How many months have an observed value (for coverage statements). */
  observed: number;
}

export function monthlyRhythm(ds: Dataset): Rhythm {
  const months = ds.months.map((month): MonthDatum => {
    const o = ds.one({ table: 'ST3', measure: 'FAE', dimension: 'total', period_type: 'month', period: month });
    const rate = ds.findDerived({ kind: 'daily_rate', measure: 'FAE', dimension: 'total', period: month })[0];
    const rank = (basis: string): number | null => {
      const r = ds.findDerived({ kind: 'rank', measure: 'FAE', dimension: 'total', period: month, categories: { basis } })[0];
      return r?.value ?? null;
    };
    const extra = rate?.extra as { days?: number } | undefined;
    return {
      month,
      count: num(o),
      days: extra?.days ?? null,
      perDay: rate?.value ?? null,
      rankCount: rank('count'),
      rankPerDay: rank('per_day'),
      obsId: o.id,
      rateId: rate?.id ?? null,
      src: `${o.src.sheet}!${o.src.cell}`,
    };
  });
  return {
    months,
    meanPerDay: ds.findDerived({ kind: 'period_daily_rate', measure: 'FAE', dimension: 'total' })[0] ?? null,
    observed: months.filter((m) => m.count !== null).length,
  };
}

/**
 * The month at an extreme of a rank column (rank 1 = highest, the largest rank = lowest). Ties resolve to the earliest month.
 * Months with no rank (missing data) are ignored, never treated as an extreme.
 */
export function extremeMonth(months: readonly MonthDatum[], key: 'rankCount' | 'rankPerDay', which: 'lowest' | 'highest'): MonthDatum | null {
  const ranked = months.filter((m) => m[key] !== null);
  if (ranked.length === 0) return null;
  return ranked.reduce((best, m) => {
    const a = best[key] ?? 0;
    const b = m[key] ?? 0;
    return which === 'lowest' ? (b > a ? m : best) : b < a ? m : best;
  });
}

export interface AnnualPoint {
  period: string;
  value: number | null;
  id: string;
}

export function annualSeries(ds: Dataset, spec: { table: string; measure: string; dimension: string; categories?: Readonly<Record<string, string>>; unit?: string }): AnnualPoint[] {
  return ds
    .find({ table: spec.table, measure: spec.measure, dimension: spec.dimension, period_type: 'fiscal_year', unit: spec.unit ?? 'count', ...(spec.categories ? { categories: spec.categories } : {}) })
    .filter((o) => (spec.categories ? Object.keys(spec.categories).length === Object.keys(o.categories).length : Object.keys(o.categories).length === 0))
    .map((o) => ({ period: o.period, value: num(o), id: o.id }))
    .sort((a, b) => a.period.localeCompare(b.period));
}

export interface Headline {
  label: string;
  measure: 'FAE' | 'FCE' | 'CC_RECORDS';
  value: number | null;
  obs: Observation;
  prev: { period: string; value: number | null } | null;
  changeAbs: Derived | undefined;
  changePct: Derived | undefined;
}

export function headlines(ds: Dataset): Headline[] {
  const fy = ds.fiscalYear;
  const specs = [
    { label: 'Finished admission episodes', measure: 'FAE', table: 'ST1' },
    { label: 'Finished consultant episodes', measure: 'FCE', table: 'ST1' },
    { label: 'Adult critical-care records', measure: 'CC_RECORDS', table: 'ST6' },
  ] as const;
  return specs.map((s) => {
    const obs = ds.one({ table: s.table, measure: s.measure, dimension: 'total', period_type: 'fiscal_year', period: fy, unit: 'count' });
    const filter = { kind: 'yoy_change_abs', measure: s.measure, dimension: 'total', period: fy } as const;
    const abs = ds.findDerived(filter).find((d) => Object.keys(d.categories).length === 0);
    const pct = ds.findDerived({ ...filter, kind: 'yoy_change_pct' }).find((d) => Object.keys(d.categories).length === 0);
    const prevYear = ds.annualYears[ds.annualYears.indexOf(fy) - 1];
    const prevObs = prevYear ? ds.find({ table: s.table, measure: s.measure, dimension: 'total', period_type: 'fiscal_year', period: prevYear, unit: 'count' })[0] : undefined;
    return { label: s.label, measure: s.measure, value: num(obs), obs, prev: prevYear ? { period: prevYear, value: num(prevObs) } : null, changeAbs: abs, changePct: pct };
  });
}

export interface MethodMonth {
  month: string;
  elective: number | null;
  emergency: number | null;
  other: number | null;
  total: number | null;
  ids: { elective: string; emergency: string; other: string; total: string };
}

export function methodMonthly(ds: Dataset): MethodMonth[] {
  return ds.months.map((month) => {
    const pick = (cat: string): Observation => ds.one({ table: 'ST3', measure: 'FAE', dimension: 'admission_method', period_type: 'month', period: month, categories: { admission_method: cat } });
    const [e, m, o] = [pick('elective'), pick('emergency'), pick('other')];
    const t = ds.one({ table: 'ST3', measure: 'FAE', dimension: 'total', period_type: 'month', period: month });
    return { month, elective: num(e), emergency: num(m), other: num(o), total: num(t), ids: { elective: e.id, emergency: m.id, other: o.id, total: t.id } };
  });
}

export interface AgeSexRow {
  band: string;
  male: number | null;
  female: number | null;
  total: number | null;
  ids: { male: string; female: string; total: string };
}

const BAND_ORDER = (band: string): number => (band === 'unknown' ? 1000 : band === '90+' ? 90 : Number.parseInt(band, 10));

/** Age bands (youngest first) with Male / Female / Total, excluding the published Total row. `unknown` is last. */
export function ageSexRows(ds: Dataset, table: 'ST2' | 'ST7', measure: 'FCE' | 'CC_RECORDS'): AgeSexRow[] {
  const bands = [...new Set(ds.find({ table, measure, dimension: 'age_by_sex', row_kind: 'category' }).map((o) => o.categories.age_band ?? ''))].sort((a, b) => BAND_ORDER(a) - BAND_ORDER(b));
  return bands.map((band) => {
    const pick = (sex: string): Observation => ds.one({ table, measure, dimension: 'age_by_sex', row_kind: 'category', categories: { age_band: band, sex } });
    const [m, f, t] = [pick('male'), pick('female'), pick('total')];
    return { band, male: num(m), female: num(f), total: num(t), ids: { male: m.id, female: f.id, total: t.id } };
  });
}

export interface RankedItem {
  key: string;
  label: string;
  value: number | null;
  rate: number | null;
  population: number | null;
  id: string;
}

const ETHNICITY_LABEL: Record<string, string> = { white: 'White', mixed: 'Mixed', asian: 'Asian', black: 'Black', other: 'Any other ethnic group', unknown: 'Unknown' };

export function ethnicityItems(ds: Dataset): RankedItem[] {
  return ds.find({ table: 'ST4', measure: 'FAE', dimension: 'ethnicity', unit: 'count' }).map((o) => {
    const key = o.categories.ethnicity ?? '';
    const cats = { ethnicity: key };
    const rate = ds.find({ table: 'ST4', measure: 'FAE', dimension: 'ethnicity', unit: 'per_100k', categories: cats })[0];
    const pop = ds.find({ table: 'ST4', measure: 'ONS_POPULATION', dimension: 'ethnicity', categories: cats })[0];
    return { key, label: ETHNICITY_LABEL[key] ?? key, value: num(o), rate: num(rate), population: num(pop), id: o.id };
  });
}

const IMD_LABEL = (d: number): string => (d === 1 ? 'Most deprived 10%' : d === 10 ? 'Least deprived 10%' : `Decile ${d}`);

export function imdItems(ds: Dataset): RankedItem[] {
  return ds
    .find({ table: 'ST4', measure: 'FAE', dimension: 'imd_decile', unit: 'count' })
    .map((o) => {
      const key = o.categories.imd_decile ?? '';
      const cats = { imd_decile: key };
      const rate = ds.find({ table: 'ST4', measure: 'FAE', dimension: 'imd_decile', unit: 'per_100k', categories: cats })[0];
      const pop = ds.find({ table: 'ST4', measure: 'ONS_POPULATION', dimension: 'imd_decile', categories: cats })[0];
      return { key, label: IMD_LABEL(Number(key)), value: num(o), rate: num(rate), population: num(pop), id: o.id };
    })
    .sort((a, b) => Number(a.key) - Number(b.key));
}

export interface SeasonGroup {
  season: string;
  seasonYear: string;
  /** null when the pipeline could not compute it (shown as a dash, never as 0). */
  perDay: number | null;
  count: number;
  days: number;
  months: string[];
  complete: boolean;
  note: string | null;
  id: string;
}

const SEASON_ORDER = ['MAM', 'JJA', 'SON', 'DJF'];

export function seasonGroups(ds: Dataset): SeasonGroup[] {
  return ds
    .findDerived({ kind: 'season_daily_rate' })
    .map((d) => {
      const x = d.extra as { months: string[]; complete: boolean; count: number; days: number };
      return { season: d.categories.season ?? '', seasonYear: d.categories.season_year ?? '', perDay: d.value, count: x.count, days: x.days, months: x.months, complete: x.complete, note: d.note, id: d.id };
    })
    .sort((a, b) => (a.months[0] ?? '').localeCompare(b.months[0] ?? '') || SEASON_ORDER.indexOf(a.season) - SEASON_ORDER.indexOf(b.season));
}

export const FORECAST_MIN_MONTHS = 36;

export interface ForecastReadiness {
  availableMonths: number;
  requiredMonths: number;
  annualCycles: number;
  ready: boolean;
}

/** Forecast readiness from what the bundle actually contains (docs/04-ANALYTICS-ML.md: at least 36 continuous comparable months). */
export function forecastReadiness(ds: Dataset): ForecastReadiness {
  const months = ds.months;
  const availableMonths = months.length;
  return { availableMonths, requiredMonths: FORECAST_MIN_MONTHS, annualCycles: Math.floor(availableMonths / 12), ready: availableMonths >= FORECAST_MIN_MONTHS };
}

export const seasonLabel = (season: string, year: string): string => `${{ DJF: 'Winter', MAM: 'Spring', JJA: 'Summer', SON: 'Autumn' }[season] ?? season} ${year}`;
