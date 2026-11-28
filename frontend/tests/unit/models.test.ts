// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import type { Dataset } from '../../src/data/dataset';
import { ageSexRows, annualSeries, ethnicityItems, forecastReadiness, headlines, imdItems, methodMonthly, monthlyRhythm, seasonGroups } from '../../src/features/models';
import { loadRealDataset } from '../helpers/bundle';

let ds: Dataset;
beforeAll(async () => {
  ds = await loadRealDataset();
});

describe('monthly rhythm', () => {
  it('has twelve observed months with counts, days, per-day rates and ranks from the pipeline', () => {
    const r = monthlyRhythm(ds);
    expect(r.months).toHaveLength(12);
    expect(r.observed).toBe(12);
    const feb = r.months.find((m) => m.month === '2026-02');
    const aug = r.months.find((m) => m.month === '2025-08');
    expect(feb).toMatchObject({ count: 1_441_869, days: 28, rankCount: 12 });
    expect(feb?.rankPerDay).toBeLessThan(12); // lowest count, NOT lowest per day
    expect(feb?.perDay).toBeCloseTo(51_495.32, 2);
    expect(aug).toMatchObject({ count: 1_478_453, days: 31, rankPerDay: 12 });
    expect(aug?.perDay).toBeCloseTo(47_692.03, 2);
    expect(r.meanPerDay?.value).toBeCloseTo(18_466_126 / 365, 6);
    expect(r.months.every((m) => /^Summary table 3!B\d+$/.test(m.src))).toBe(true);
  });
});

describe('headline figures', () => {
  it('returns FAE, FCE and critical-care records as three separate measures with their year-on-year change', () => {
    const h = headlines(ds);
    expect(h.map((x) => [x.measure, x.value])).toEqual([['FAE', 18_466_126], ['FCE', 22_627_070], ['CC_RECORDS', 234_806]]);
    expect(h[0]?.changeAbs?.value).toBe(-2730);
    expect(h[0]?.prev).toEqual({ period: '2024-25', value: 18_468_856 });
    expect(h[2]?.changeAbs?.value).toBe(-83);
    expect(new Set(h.map((x) => x.obs.measure)).size).toBe(3); // never merged
  });
});

describe('annual series', () => {
  it('returns ten fiscal years of FAE in order, and a method series without leaking other categories', () => {
    const fae = annualSeries(ds, { table: 'ST1', measure: 'FAE', dimension: 'total' });
    expect(fae).toHaveLength(10);
    expect(fae[0]).toMatchObject({ period: '2016-17', value: 16_546_667 });
    expect(fae.at(-1)).toMatchObject({ period: '2025-26', value: 18_466_126 });
    const lowest = fae.reduce((a, b) => ((a.value ?? Infinity) <= (b.value ?? Infinity) ? a : b));
    expect(lowest.period).toBe('2020-21');
    const ele = annualSeries(ds, { table: 'ST1', measure: 'FAE', dimension: 'admission_method', categories: { admission_method: 'elective' } });
    expect(ele).toHaveLength(10);
    expect(ele.at(-1)?.value).toBe(10_012_719);
  });
});

describe('pathways, demographics and composition', () => {
  it('method months reconcile to the published monthly total', () => {
    const rows = methodMonthly(ds);
    expect(rows).toHaveLength(12);
    for (const r of rows) expect((r.elective ?? 0) + (r.emergency ?? 0) + (r.other ?? 0)).toBe(r.total);
  });

  it('age by sex: nineteen bands plus unknown last, Male + Female = Total, no total row, FCE and CC kept apart', () => {
    const rows = ageSexRows(ds, 'ST2', 'FCE');
    expect(rows).toHaveLength(20);
    expect(rows[0]?.band).toBe('0-4');
    expect(rows.at(-2)?.band).toBe('90+');
    expect(rows.at(-1)?.band).toBe('unknown');
    expect(rows.every((r) => (r.male ?? 0) + (r.female ?? 0) === r.total)).toBe(true);
    expect(rows.find((r) => r.band === '75-79')?.total).toBe(2_280_481);
    const cc = ageSexRows(ds, 'ST7', 'CC_RECORDS');
    expect(cc.find((r) => r.band === '75-79')?.total).toBe(27_849);
  });

  it('ethnicity and IMD carry published rates; Unknown ethnicity has no population or rate (null, not zero)', () => {
    const eth = ethnicityItems(ds);
    expect(eth).toHaveLength(6);
    const unknown = eth.find((e) => e.key === 'unknown');
    expect(unknown).toMatchObject({ value: 2_500_743, rate: null, population: null });
    expect(eth.find((e) => e.key === 'white')?.rate).toBeCloseTo(28_756.77, 2);
    const imd = imdItems(ds);
    expect(imd).toHaveLength(10);
    expect(imd[0]).toMatchObject({ label: 'Most deprived 10%', value: 1_977_241 });
    expect(imd.at(-1)?.label).toBe('Least deprived 10%');
  });
});

describe('seasons and forecast readiness', () => {
  it('groups seasons with completeness; December sits in the following winter', () => {
    const g = seasonGroups(ds);
    expect(g.map((x) => `${x.season} ${x.seasonYear}:${x.complete ? 'complete' : 'incomplete'}`)).toEqual([
      'MAM 2025:incomplete', 'JJA 2025:complete', 'SON 2025:complete', 'DJF 2025-26:complete', 'MAM 2026:incomplete',
    ]);
    expect(g.find((x) => x.season === 'DJF')?.months).toEqual(['2025-12', '2026-01', '2026-02']);
  });

  it('is NOT forecast-ready on twelve months: reads the bundle instead of a typed number', () => {
    expect(forecastReadiness(ds)).toEqual({ availableMonths: 12, requiredMonths: 36, annualCycles: 1, ready: false });
  });
});
