import { useMemo, useState } from 'react';
import { DataGate } from '../../components/DataGate';
import { SegmentedControl } from '../../components/SegmentedControl';
import { ChartCard } from '../../charts/ChartCard';
import { DonutChart } from '../../charts/DonutChart';
import { LineChart } from '../../charts/LineChart';
import { MonthlyRhythmChart, type RhythmMode } from '../../charts/MonthlyRhythmChart';
import type { Dataset } from '../../data/dataset';
import { fmtInt, fmtSignedInt, fmtSignedPercent, fyStamp, monthLong, monthYear, MISSING } from '../../lib/format';
import { annualSeries, extremeMonth, forecastReadiness, headlines, methodMonthly, monthlyRhythm, type MonthDatum } from '../models';
import { StartHere } from './StartHere';

const MODE_OPTIONS = [
  { value: 'count', label: 'Per month' },
  { value: 'per_day', label: 'Per calendar day' },
] as const;

const perDayText = (m: MonthDatum): string => (m.perDay === null ? MISSING : `${fmtInt(m.perDay)} a day`);
const countText = (m: MonthDatum): string => (m.count === null ? MISSING : fmtInt(m.count));

export function OverviewPage() {
  return <DataGate>{(dataset) => <OverviewBody ds={dataset} />}</DataGate>;
}

function OverviewBody({ ds }: { ds: Dataset }) {
  const fy = ds.fiscalYear;
  const stamp = fyStamp(fy);
  const heads = useMemo(() => headlines(ds), [ds]);
  const rhythm = useMemo(() => monthlyRhythm(ds), [ds]);
  const fae = useMemo(() => annualSeries(ds, { table: 'ST1', measure: 'FAE', dimension: 'total' }), [ds]);
  const fce = useMemo(() => annualSeries(ds, { table: 'ST1', measure: 'FCE', dimension: 'total' }), [ds]);
  const readiness = useMemo(() => forecastReadiness(ds), [ds]);
  const [mode, setMode] = useState<RhythmMode>('count');
  const [selected, setSelected] = useState<string | null>(null);

  const lowCount = extremeMonth(rhythm.months, 'rankCount', 'lowest');
  const lowRate = extremeMonth(rhythm.months, 'rankPerDay', 'lowest');
  const highCount = extremeMonth(rhythm.months, 'rankCount', 'highest');
  const picked = rhythm.months.find((m) => m.month === selected) ?? null;

  const elective = ds.one({ table: 'ST1', measure: 'FAE', dimension: 'admission_method', period_type: 'fiscal_year', period: fy, categories: { admission_method: 'elective' } });
  const emergency = ds.one({ table: 'ST1', measure: 'FAE', dimension: 'admission_method', period_type: 'fiscal_year', period: fy, categories: { admission_method: 'emergency' } });
  const total = ds.one({ table: 'ST1', measure: 'FAE', dimension: 'total', period_type: 'fiscal_year', period: fy, unit: 'count' });
  const residual = ds.findDerived({ kind: 'residual_other', measure: 'FAE', period: fy })[0];
  const seen = (o: { status: string; value: number | null }): number | null => (o.status === 'observed' ? o.value : null);
  const e = seen(elective);
  const m = seen(emergency);
  const t = seen(total);
  const r = residual?.value ?? null;
  const parts = e !== null && m !== null && t !== null && r !== null ? { elective: e, emergency: m, total: t, other: r } : null;
  // Does the monthly table's own "Other" column add up to the same figure? Decided from the data, never assumed.
  let monthlyOther: number | null = 0;
  for (const month of methodMonthly(ds)) {
    if (month.other === null) {
      monthlyOther = null;
      break;
    }
    monthlyOther += month.other;
  }
  const otherMatches = parts !== null && monthlyOther !== null && monthlyOther === parts.other;

  const source = `NHS England, Hospital Admitted Patient Care Activity ${stamp}`;
  const scope = [
    ['measure', 'FAE (finished admission episodes), England'],
    ['period', `Fiscal year ${fy}`],
    ['source', source],
  ] as const;

  return (
    <>
      <section className="wl-stats" aria-label={`Headline totals, fiscal year ${stamp}`}>
        {heads.map((h) => (
          <div key={h.measure} className="wl-stat">
            <p className="wl-stat__label">{h.label}</p>
            <p className="wl-stat__num num">{h.value === null ? MISSING : fmtInt(h.value)}</p>
            <p className="wl-stat__delta">
              {h.changePct?.value != null && h.changeAbs?.value != null && h.prev ? (
                <>
                  <span className="num">{fmtSignedPercent(h.changePct.value, Math.abs(h.changePct.value) < 0.1 ? 2 : 1)}</span> on {fyStamp(h.prev.period)} ({fmtSignedInt(h.changeAbs.value)})
                </>
              ) : (
                'No prior-year comparison published'
              )}
            </p>
            <p className="wl-stat__src">{`${h.obs.src.sheet}, cell ${h.obs.src.cell} · ${h.measure === 'CC_RECORDS' ? 'records, not patients' : 'episodes, not patients'}`}</p>
          </div>
        ))}
      </section>

      <section className="wl-section" aria-labelledby="ov-rhythm">
        <h2 id="ov-rhythm" className="wl-section-title">
          Month by month
        </h2>
        <ChartCard
          figure="FIG 01"
          title="Admission rhythm"
          question="Which months carry the most admissions, and does that change once month length is taken out?"
          tone="dark"
          source={`${source} · Summary table 3 · FY ${fy}`}
          controls={<SegmentedControl legend="Measure" options={MODE_OPTIONS} value={mode} onChange={setMode} />}
          explainer={{
            data: `Finished admission episodes (FAE) in England for each month of fiscal year ${fy}. Per-day values divide each month's count by its calendar days.`,
            encoding: 'Bar length from a zero baseline is the value. Orange fill marks the highest month and an outlined bar the lowest in the selected measure. The dashed line is the mean per-day rate over the months present.',
            conclude: [
              'Which months had more or fewer FAEs in this fiscal year.',
              'Whether the ranking of months changes once month length is removed.',
            ],
            cannot: [
              'That this pattern recurs every year: one fiscal year is observed here.',
              'Anything about people: FAEs count episodes, and one person can have several.',
            ],
            limits: [
              `The ${readiness.availableMonths} monthly values come from a single annual release; provisional or revised status is not confirmed.`,
              'Elective and emergency admissions alone do not add up to the monthly total; the method mix is on the Admission pathways view.',
            ],
          }}
          table={{
            caption: `FAE by month, ${fy}: count, days in month, count per calendar day, and rank (1 = highest)`,
            columns: ['Month', 'FAE', 'Days', 'FAE per day', 'Rank by count', 'Rank by per day'],
            rows: rhythm.months.map((m) => [monthYear(m.month), m.count, m.days, m.perDay, m.rankCount, m.rankPerDay]),
            render: (v, c) => (v === null ? MISSING : typeof v === 'string' ? v : c === 1 || c === 3 ? fmtInt(v) : String(v)),
          }}
          exportSpec={{
            filename: `wardline-fae-monthly-${fy}.csv`,
            header: ['month', 'fae', 'days', 'fae_per_day', 'rank_by_count', 'rank_by_per_day', 'source_cell'],
            rows: rhythm.months.map((m) => [m.month, m.count, m.days, m.perDay, m.rankCount, m.rankPerDay, m.src]),
            meta: [...scope, ['table', 'Summary table 3; per-day and ranks derived by the Wardline pipeline']],
          }}
        >
          <MonthlyRhythmChart data={rhythm.months} mode={mode} selected={selected} onSelect={setSelected} meanPerDay={rhythm.meanPerDay?.value ?? null} />
        </ChartCard>

        <div className="wl-callout" aria-live="polite">
          {picked ? (
            <p>
              <strong>{monthLong(picked.month)}:</strong> {picked.count === null ? 'not observed' : `${fmtInt(picked.count)} FAEs`} over {picked.days ?? MISSING} days, {perDayText(picked)}. Ranked{' '}
              {picked.rankCount ?? MISSING} by count and {picked.rankPerDay ?? MISSING} by per-day rate. <span className="wl-callout__src">Source {picked.src}.</span>
            </p>
          ) : lowCount && lowRate && highCount ? (
            <p>
              {lowCount.month === lowRate.month ? (
                <>
                  <strong>{monthLong(lowCount.month)}</strong> is the lowest month both by count ({countText(lowCount)}) and per calendar day ({perDayText(lowCount)}).
                </>
              ) : (
                <>
                  By count, <strong>{monthLong(lowCount.month)}</strong> is the lowest month ({countText(lowCount)} FAEs), but it runs at {perDayText(lowCount)}. Per calendar day the lowest is{' '}
                  <strong>{monthLong(lowRate.month)}</strong> at {perDayText(lowRate)}. The two measures disagree because months differ in length.
                </>
              )}{' '}
              {monthLong(highCount.month)} is the highest by count. Select a month for its detail.
            </p>
          ) : (
            <p>Select a month for its detail.</p>
          )}
        </div>
      </section>

      <section className="wl-section wl-section--two" aria-labelledby="ov-structure">
        <h2 id="ov-structure" className="wl-section-title">
          Structure and history
        </h2>
        <div className="wl-pair">
          <ChartCard
            figure="FIG 02"
            title={`How the ${stamp} admissions began`}
            question="What share of finished admission episodes were elective, emergency, or neither?"
            source={`${source} · Summary table 1 · FY ${fy}`}
            explainer={{
              data: `FAE by admission method for ${fy}. Elective and emergency are published columns of the annual table; the third slice is the part of the published FAE total that is neither, computed as total minus the two.`,
              encoding: 'Arc length is the share of the published total. The counts and shares are also listed beside the ring.',
              conclude: ['The relative size of elective and emergency admission episodes in this year.'],
              cannot: ['What the remainder consists of: the workbook does not define it.', 'Clinical urgency or outcome.'],
              limits: [
                otherMatches
                  ? "The monthly table (Summary table 3) publishes this part as an 'Other' column, and its twelve months sum to the same figure. The annual table has no such column."
                  : 'The annual table has no column for this part, so it is computed; it could not be matched to the monthly table.',
              ],
            }}
            table={{
              caption: `FAE by admission method, ${fy}`,
              columns: ['Group', 'FAE'],
              rows: parts
                ? [
                    ['Elective', parts.elective],
                    ['Emergency', parts.emergency],
                    ['Other: published total minus elective and emergency', parts.other],
                    ['Published total', parts.total],
                  ]
                : [],
              render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
            }}
            exportSpec={{
              filename: `wardline-fae-composition-${fy}.csv`,
              header: ['group', 'fae', 'basis'],
              rows: parts
                ? [
                    ['elective', parts.elective, 'published'],
                    ['emergency', parts.emergency, 'published'],
                    ['other', parts.other, otherMatches ? 'derived: total - elective - emergency; equals the sum of the monthly Other column (Summary table 3)' : 'derived: total - elective - emergency'],
                    ['total', parts.total, 'published'],
                  ]
                : [],
              meta: [...scope, ['table', 'Summary table 1']],
            }}
          >
            {parts ? (
              <DonutChart
                title={`Share of ${stamp} finished admission episodes that were emergency, elective, or the remainder`}
                total={parts.total}
                totalLabel="Published FAE total"
                slices={[
                  { key: 'emergency', label: 'Emergency', value: parts.emergency, role: 'hi' },
                  { key: 'elective', label: 'Elective', value: parts.elective, role: 's1' },
                  { key: 'other', label: 'Other (neither)', value: parts.other, role: 's2' },
                ]}
              />
            ) : (
              <p className="wl-notice">The admission-method counts for {fy} are not available in this bundle.</p>
            )}
          </ChartCard>

          <ChartCard
            figure="FIG 03"
            title="Ten fiscal years of activity"
            question="How have episodes changed from 2016-17 to the latest release?"
            source={`${source} · Summary table 1`}
            explainer={{
              data: 'Annual FAE and FCE for England. These are different measures: an admission can contain several consultant episodes, so FCE is higher.',
              encoding: 'Position on a zero-based axis. The solid line is FAE and the dashed line is FCE. Each point is one fiscal year.',
              conclude: ['The direction and size of annual change in each measure separately.'],
              cannot: ['Seasonality: annual totals contain no within-year information.', 'Why the totals changed: the source does not say.'],
              limits: ['Each year is a separate annual release; revisions between releases have not been checked.'],
            }}
            table={{
              caption: 'Annual FAE and FCE, England',
              columns: ['Fiscal year', 'FAE', 'FCE'],
              rows: fae.map((p, i) => [p.period, p.value, fce[i]?.value ?? null]),
              render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
            }}
            exportSpec={{
              filename: 'wardline-annual-fae-fce.csv',
              header: ['fiscal_year', 'fae', 'fce'],
              rows: fae.map((p, i) => [p.period, p.value, fce[i]?.value ?? null]),
              meta: [['measure', 'FAE and FCE (separate measures), England'], ['source', source], ['table', 'Summary table 1']],
            }}
          >
            <LineChart
              title="Annual finished admission episodes and finished consultant episodes, England"
              yTitle="Episodes per year"
              zeroBaseline
              xLabel={(x) => fyStamp(x)}
              format={fmtInt}
              series={[
                { id: 'fae', label: 'FAE (admissions)', role: 'hi', points: fae.map((p) => ({ x: p.period, y: p.value, id: p.id })) },
                { id: 'fce', label: 'FCE (consultant episodes)', role: 's2', dashed: true, points: fce.map((p) => ({ x: p.period, y: p.value, id: p.id })) },
              ]}
            />
          </ChartCard>
        </div>
      </section>

      <section className="wl-note" aria-labelledby="ov-scope">
        <h2 id="ov-scope" className="wl-section-title">
          What this evidence can and cannot show
        </h2>
        <p>
          The monthly hospital episode values cover {readiness.availableMonths} months of one fiscal year, so this is a <strong>within-year view, not evidence of recurring seasonality</strong>. Recurrence needs at least{' '}
          {readiness.requiredMonths / 12} comparable years of monthly data; this bundle has {readiness.annualCycles}. Admissions are episodes, not patients, and the figures describe England as a whole. A separate series of emergency admissions, a different measure, covers several years: see Emergency demand.
        </p>
      </section>

      <StartHere />
    </>
  );
}
