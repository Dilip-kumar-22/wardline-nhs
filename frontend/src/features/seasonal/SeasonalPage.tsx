import { useMemo, useState } from 'react';
import { ChartCard } from '../../charts/ChartCard';
import { HeatStrip } from '../../charts/HeatStrip';
import type { RhythmMode } from '../../charts/MonthlyRhythmChart';
import { RankSlope } from '../../charts/RankSlope';
import { SeasonalClock } from '../../charts/SeasonalClock';
import { DataGate } from '../../components/DataGate';
import { SeriesNote } from '../emergency/SeriesNote';
import { Icon } from '../../components/Icon';
import { SegmentedControl } from '../../components/SegmentedControl';
import type { Dataset } from '../../data/dataset';
import { fmtInt, fyStamp, monthLong, monthShort, monthYear, MISSING } from '../../lib/format';
import { extremeMonth, forecastReadiness, monthlyRhythm, seasonGroups, seasonLabel } from '../models';

const MODE_OPTIONS = [
  { value: 'count', label: 'Per month' },
  { value: 'per_day', label: 'Per calendar day' },
] as const;

export function SeasonalPage() {
  return <DataGate>{(dataset) => <SeasonalBody ds={dataset} />}</DataGate>;
}

function SeasonalBody({ ds }: { ds: Dataset }) {
  const fy = ds.fiscalYear;
  const stamp = fyStamp(fy);
  const rhythm = useMemo(() => monthlyRhythm(ds), [ds]);
  const seasons = useMemo(() => seasonGroups(ds), [ds]);
  const readiness = useMemo(() => forecastReadiness(ds), [ds]);
  const [mode, setMode] = useState<RhythmMode>('count');
  const [selected, setSelected] = useState<string | null>(null);

  const lowCount = extremeMonth(rhythm.months, 'rankCount', 'lowest');
  const lowRate = extremeMonth(rhythm.months, 'rankPerDay', 'lowest');
  const highlight = [lowCount?.month, lowRate?.month].filter((m): m is string => m !== undefined);
  const source = `NHS England, Hospital Admitted Patient Care Activity ${stamp} · Summary table 3 · FY ${fy}`;
  const scope = [
    ['measure', 'FAE (finished admission episodes), England'],
    ['period', `Fiscal year ${fy}, April to March`],
    ['source', source],
  ] as const;
  const picked = rhythm.months.find((m) => m.month === selected) ?? null;

  return (
    <>
      <section className="wl-note wl-note--lead" aria-labelledby="se-scope">
        <h2 id="se-scope" className="wl-section-title">
          Read this first
        </h2>
        <p>
          Only <strong>{readiness.availableMonths} months of one fiscal year</strong> are published in the annual release behind this build, so everything on this page is a{' '}
          <strong>within-year activity view</strong>. It cannot show that a pattern recurs. That needs at least {readiness.requiredMonths / 12} comparable years of monthly data; this bundle has{' '}
          {readiness.annualCycles}.
        </p>
      </section>

      <section className="wl-section" aria-labelledby="se-matrix">
        <h2 id="se-matrix" className="wl-section-title">
          Month by month, side by side
        </h2>
        <ChartCard
          figure="FIG 04"
          title="Seasonal intelligence matrix: one fiscal year"
          question="Where in the fiscal year is activity highest and lowest, and does month length change that?"
          source={source}
          controls={<SegmentedControl legend="Measure" options={MODE_OPTIONS} value={mode} onChange={setMode} />}
          explainer={{
            data: `Finished admission episodes (FAE) per month, England, fiscal year ${fy}. One row per fiscal year; this build holds one row.`,
            encoding: 'Cell colour runs from the lowest to the highest value shown (a relative scale, not an absolute one). The number under each cell is the value itself, so colour never carries it alone. A hatched cell would be a month that is not observed.',
            conclude: ['Which months sit at the top and bottom of this fiscal year, and how far apart they are.'],
            cannot: ['That the same months are high or low every year: there is no second year to compare.', 'Why a month is high or low.'],
            limits: ['One annual release; revision status is not confirmed.', 'Per-day values divide by calendar days only; they do not adjust for working days.'],
          }}
          table={{
            caption: `FAE by month, ${fy}`,
            columns: ['Month', 'FAE', 'FAE per day'],
            rows: rhythm.months.map((m) => [monthYear(m.month), m.count, m.perDay]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: `wardline-seasonal-matrix-${fy}.csv`,
            header: ['month', 'fae', 'fae_per_day', 'source_cell'],
            rows: rhythm.months.map((m) => [m.month, m.count, m.perDay, m.src]),
            meta: [...scope, ['note', 'Within-year view of one fiscal year; not evidence of recurring seasonality']],
          }}
        >
          <HeatStrip rows={[{ label: `FY ${fy}`, months: rhythm.months }]} mode={mode} selected={selected} onSelect={setSelected} />
        </ChartCard>
        <div className="wl-callout" aria-live="polite">
          {picked ? (
            <p>
              <strong>{monthLong(picked.month)}:</strong> {picked.count === null ? 'not observed' : `${fmtInt(picked.count)} FAEs`} over {picked.days ?? MISSING} days
              {picked.perDay === null ? '' : `, ${fmtInt(picked.perDay)} a day`}. Rank {picked.rankCount ?? MISSING} by count, {picked.rankPerDay ?? MISSING} by per-day rate.{' '}
              <span className="wl-callout__src">Source {picked.src}.</span>
            </p>
          ) : (
            <p>Select a month for its detail.</p>
          )}
        </div>
      </section>

      <section className="wl-section" aria-labelledby="se-rank">
        <h2 id="se-rank" className="wl-section-title">
          Does month length reorder the months?
        </h2>
        <ChartCard
          figure="FIG 05"
          title="Rank shift"
          question="How does each month's rank change when counts are converted to a per-calendar-day rate?"
          source={source}
          explainer={{
            data: `The rank of each month of ${fy} by monthly FAE count (left) and by FAE per calendar day (right). Rank 1 is the highest.`,
            encoding: 'Each line joins a month on the left to the same month on the right. A flat line means month length did not change its place; a steep line means it did. Heavier lines mark the lowest month by count and the lowest per calendar day.',
            conclude: ['Which months change place once the number of days is taken into account.'],
            cannot: ['That the per-day order reflects demand: it removes month length only.'],
            limits: ['Ranks come from a single fiscal year.'],
          }}
          table={{
            caption: `Month ranks, ${fy} (1 = highest)`,
            columns: ['Month', 'Rank by count', 'Rank by per day'],
            rows: rhythm.months.map((m) => [monthYear(m.month), m.rankCount, m.rankPerDay]),
            render: (v) => (v === null ? MISSING : String(v)),
          }}
          exportSpec={{
            filename: `wardline-rank-shift-${fy}.csv`,
            header: ['month', 'rank_by_count', 'rank_by_per_day'],
            rows: rhythm.months.map((m) => [m.month, m.rankCount, m.rankPerDay]),
            meta: [...scope],
          }}
        >
          <RankSlope data={rhythm.months} highlight={highlight} selected={selected} />
        </ChartCard>
        {lowCount && lowRate && (
          <p className="wl-lede-note">
            {lowCount.month === lowRate.month ? (
              <>{monthLong(lowCount.month)} is lowest both by count and per calendar day.</>
            ) : (
              <>
                {monthLong(lowCount.month)} is lowest by count; {monthLong(lowRate.month)} is lowest per calendar day. {monthShort(lowCount.month)} has fewer days than {monthShort(lowRate.month)}, which is why the two orders differ.
              </>
            )}
          </p>
        )}
      </section>

      <section className="wl-section" aria-labelledby="se-clock">
        <h2 id="se-clock" className="wl-section-title">
          The year as a cycle
        </h2>
        <ChartCard
          figure="FIG 12"
          title="Seasonal clock"
          question="Seen as a dial of calendar months, where does activity bulge and where does it dip?"
          source={source}
          controls={<SegmentedControl legend="Measure" options={MODE_OPTIONS} value={mode} onChange={setMode} />}
          explainer={{
            data: `The same twelve monthly FAE values as FIG 04 (fiscal year ${fy}), placed on a dial by calendar month with January at the top and months running clockwise.`,
            encoding: 'Each wedge reaches out from the inner ring in proportion to its value; the ring marks zero and the faint circles mark values. Orange marks the highest month and an outlined wedge the lowest in the selected measure.',
            conclude: ['Which calendar months sit at the top and bottom of this fiscal year.'],
            cannot: ['That the shape repeats each year: each month appears once, so there is nothing to compare it with.', 'Exact differences: lengths along a radius are harder to compare than bars, so read the values from the table.'],
            limits: ['Fiscal-year order (April to March) is rearranged into calendar order, so the dial breaks the year between March and April rather than at January.', 'Per-day values remove month length only.'],
          }}
          table={{
            caption: `FAE by calendar month, ${fy}`,
            columns: ['Month', 'FAE', 'FAE per day'],
            rows: rhythm.months.map((m) => [monthYear(m.month), m.count, m.perDay]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: `wardline-seasonal-clock-${fy}.csv`,
            header: ['month', 'fae', 'fae_per_day', 'source_cell'],
            rows: rhythm.months.map((m) => [m.month, m.count, m.perDay, m.src]),
            meta: [...scope, ['note', 'Within-year view of one fiscal year; not evidence of recurring seasonality']],
          }}
        >
          <SeasonalClock data={rhythm.months} mode={mode} selected={selected} onSelect={setSelected} />
        </ChartCard>
      </section>

      <section className="wl-section" aria-labelledby="se-seasons">
        <h2 id="se-seasons" className="wl-section-title">
          Meteorological seasons
        </h2>
        <p className="wl-lede-note">
          Seasons group three calendar months. Winter is December to February and belongs to the year in which it ends, so December 2025 is in winter 2025-26. A season is only comparable when all three months are present.
        </p>
        <div className="wl-tablewrap" tabIndex={0} role="region" aria-label="Season totals table">
          <table className="wl-table">
            <caption>FAE by meteorological season, {fy}</caption>
            <thead>
              <tr>
                <th scope="col">Season</th>
                <th scope="col">Months present</th>
                <th scope="col">Days</th>
                <th scope="col">FAE</th>
                <th scope="col">FAE per day</th>
                <th scope="col">Coverage</th>
              </tr>
            </thead>
            <tbody>
              {seasons.map((s) => (
                <tr key={s.id}>
                  <th scope="row">{seasonLabel(s.season, s.seasonYear)}</th>
                  <td className="wl-table__text">{s.months.map((m) => monthShort(m)).join(', ')}</td>
                  <td className="num">{s.days}</td>
                  <td className="num">{fmtInt(s.count)}</td>
                  <td className="num">{s.perDay === null ? MISSING : fmtInt(s.perDay)}</td>
                  <td className="wl-table__text">{s.complete ? 'Complete' : `Partial (${s.months.length} of 3 months)`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="wl-section" aria-labelledby="se-unavailable">
        <h2 id="se-unavailable" className="wl-section-title">
          What this build cannot show for hospital episodes
        </h2>
        <SeriesNote kind="seasonal" />
        <div className="wl-unavail-list">
          {[
            ['Recurring seasonal pattern', `Needs the same month in at least ${readiness.requiredMonths / 12} years. This bundle holds ${readiness.annualCycles}.`],
            ['Same-month year-on-year change', 'Needs monthly values for a second fiscal year. Only annual totals exist for earlier years.'],
            ['Month-of-year effect', 'Needs repeated observations of each calendar month; each month appears once.'],
            ['Seasonal terrain (3D)', `A surface needs a grid of years by months. This bundle has ${readiness.annualCycles} year of monthly values: one row, which is a strip, not a surface. FIG 04 is the 2D equivalent and shows the same values.`],
          ].map(([title, why]) => (
            <section key={title} className="wl-unavailable" aria-label={`${title}: unavailable`}>
              <div className="wl-unavailable__head">
                <Icon name="unavailable" size={22} />
                <h3>{title}</h3>
              </div>
              <p>{why}</p>
              <p>
                Earlier monthly releases are listed in the acquisition request (<code>MANUAL_DATA_ACQUISITION.md</code>); until they are retrieved and verified, no recurrence or forecast result for hospital episodes is shown.
              </p>
            </section>
          ))}
        </div>
      </section>
    </>
  );
}
