/** Selectors over the second bundle. Like models.ts: find and shape what the pipeline computed; compute nothing new. */
import type { SeriesAnalysis, SeriesBundle } from '../../data/series';
import { monthLong, monthShort } from '../../lib/format';

export const FY_MONTHS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3] as const;

export function monthName(month: number): string {
  return monthLong(`2000-${String(month).padStart(2, '0')}`).replace(' 2000', '');
}

export function monthAbbrev(month: number): string {
  return monthShort(`2000-${String(month).padStart(2, '0')}`);
}

export interface GridRow {
  fiscalYear: string;
  /** all 12 months have a trend value */
  comparable: boolean;
  disrupted: boolean;
  /** some month's trend window touches the disruption, so the year is not in the main summaries */
  affected: boolean;
  cells: readonly ({ period: string; index: number | null; perDay: number; count: number; affected: boolean } | null)[];
}

export function gridRows(analysis: SeriesAnalysis): GridRow[] {
  return analysis.fiscal_years.map((fy) => ({
    fiscalYear: fy.fiscal_year,
    comparable: fy.comparable,
    disrupted: fy.disrupted,
    affected: fy.affected,
    cells: FY_MONTHS.map((m) => {
      const row = analysis.matrix.find((r) => r.fiscal_year === fy.fiscal_year && r.month === m);
      return row ? { period: row.period, index: row.index, perDay: row.per_day, count: row.count, affected: row.affected } : null;
    }),
  }));
}

export interface Findings {
  years: number;
  always: { above: readonly number[]; below: readonly number[] };
  lowestMonth: { month: number; count: number };
  seasonsAbove: readonly { season: string; yearsAbove: number; years: number; mean: number }[];
}

const SEASON_NAMES = { DJF: 'Winter (Dec–Feb)', MAM: 'Spring (Mar–May)', JJA: 'Summer (Jun–Aug)', SON: 'Autumn (Sep–Nov)' } as const;

export function seasonName(season: 'DJF' | 'MAM' | 'JJA' | 'SON'): string {
  return SEASON_NAMES[season];
}

/** What holds in every comparable year outside the disruption, read from the profile the pipeline computed. */
export function findings(analysis: SeriesAnalysis): Findings {
  const profile = analysis.month_profile;
  const years = analysis.primary_years.length;
  const troughs = Object.entries(analysis.extremes.trough_month_counts).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
  const [lowest] = troughs;
  return {
    years,
    always: {
      above: profile.filter((p) => p.years_above_1 === p.years).map((p) => p.month),
      below: profile.filter((p) => p.years_above_1 === 0).map((p) => p.month),
    },
    lowestMonth: { month: Number(lowest?.[0] ?? 0), count: lowest?.[1] ?? 0 },
    seasonsAbove: analysis.season_profile.map((s) => ({ season: seasonName(s.season), yearsAbove: s.years_above_1, years: s.years, mean: s.mean })),
  };
}

export interface MonthlyPoint {
  period: string;
  count: number;
  perDay: number;
}

export function monthlyPoints(bundle: SeriesBundle): MonthlyPoint[] {
  return bundle.analysis.matrix.map((r) => ({ period: r.period, count: r.count, perDay: r.per_day }));
}

export function sourceLine(bundle: SeriesBundle): string {
  const s = bundle.manifest.source;
  return `NHS England, A&E Attendances and Emergency Admissions, monthly time series (published ${s.release_date})`;
}
