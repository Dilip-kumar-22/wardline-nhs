import { useMemo, useState } from 'react';
import { ChartCard } from '../../charts/ChartCard';
import { LineChart } from '../../charts/LineChart';
import { ProfileRange } from '../../charts/ProfileRange';
import { YearMonthGrid } from '../../charts/YearMonthGrid';
import { SegmentedControl } from '../../components/SegmentedControl';
import { SeriesGate } from '../../components/SeriesGate';
import type { SeriesBundle } from '../../data/series';
import { fmtDecimal, fmtInt, monthYear, MISSING } from '../../lib/format';
import { FY_MONTHS, findings, gridRows, monthAbbrev, monthName, monthlyPoints, seasonName, sourceLine } from './model';

const MEASURE_OPTIONS = [
  { value: 'per_day', label: 'Per calendar day' },
  { value: 'count', label: 'Per month' },
] as const;
const YEAR_OPTIONS = [
  { value: 'primary', label: 'Without COVID years' },
  { value: 'all', label: 'All complete years' },
] as const;

const pctFromIndex = (index: number): string => {
  const v = (index - 1) * 100;
  return `${v < -0.05 ? '−' : v > 0.05 ? '+' : ''}${fmtDecimal(Math.abs(v), 1)}%`;
};

const list = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? 'none') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`);

export function EmergencyPage() {
  return <SeriesGate>{(series) => <EmergencyBody bundle={series} />}</SeriesGate>;
}

function EmergencyBody({ bundle }: { bundle: SeriesBundle }) {
  const { analysis, manifest } = bundle;
  const [measure, setMeasure] = useState<'per_day' | 'count'>('per_day');
  const [years, setYears] = useState<'primary' | 'all'>('primary');
  const points = useMemo(() => monthlyPoints(bundle), [bundle]);
  const rows = useMemo(() => gridRows(analysis), [analysis]);
  const found = useMemo(() => findings(analysis), [analysis]);
  const source = sourceLine(bundle);
  const latest = points[points.length - 1];
  const lastComplete = [...analysis.fiscal_years].reverse().find((f) => f.complete);
  const profile = years === 'primary' ? analysis.month_profile : analysis.month_profile_all_years;
  const yearsLabel = years === 'primary' ? `the ${analysis.primary_years.length} years whose trend is not touched by the COVID disruption` : `all ${analysis.all_complete_years.length} complete years`;
  const scope = [
    ['measure', 'Total emergency admissions (monthly A&E collection; not HES finished admission episodes), England'],
    ['source', source],
    ['source file sha256', manifest.source.sha256],
  ] as const;
  const disruption = { from: analysis.disruption_window[0], to: analysis.disruption_window[1], label: 'COVID' };

  return (
    <>
      <section className="wl-note wl-note--lead" aria-labelledby="em-measure">
        <h2 id="em-measure" className="wl-section-title">
          A different measure from the other pages
        </h2>
        <p>
          These are <strong>emergency admissions reported by providers to the monthly A&amp;E collection</strong>. They are not the finished admission episodes of Hospital Episode Statistics used on the other pages, and the two are never added together or plotted on one axis.
        </p>
      </section>

      <section className="wl-stats" aria-label="Where the series stands">
        {latest && (
          <div className="wl-stat">
            <p className="wl-stat__label">{`Latest month, ${monthYear(latest.period)}`}</p>
            <p className="wl-stat__num num">{fmtInt(latest.count)}</p>
            <p className="wl-stat__delta">{`${fmtInt(latest.perDay)} emergency admissions a day`}</p>
          </div>
        )}
        {lastComplete && (
          <div className="wl-stat">
            <p className="wl-stat__label">{`Fiscal year ${lastComplete.fiscal_year}`}</p>
            <p className="wl-stat__num num">{fmtInt(lastComplete.total)}</p>
            <p className="wl-stat__delta">{`${fmtInt(lastComplete.per_day)} a day`}</p>
          </div>
        )}
        <div className="wl-stat">
          <p className="wl-stat__label">Reported months</p>
          <p className="wl-stat__num num">{manifest.coverage.months}</p>
          <p className="wl-stat__src">{`${monthYear(manifest.coverage.from)} to ${monthYear(manifest.coverage.to)}; ${manifest.coverage.estimated_months_excluded} earlier workbook months excluded`}</p>
        </div>
      </section>

      <section className="wl-section" aria-labelledby="em-series">
        <h2 id="em-series" className="wl-section-title">
          The whole series
        </h2>
        <ChartCard
          figure="FIG 13"
          title="Emergency admissions by month"
          question="How has the level of emergency admissions moved since June 2015?"
          source={source}
          controls={<SegmentedControl legend="Measure" options={MEASURE_OPTIONS} value={measure} onChange={setMeasure} />}
          explainer={{
            data: `Total emergency admissions per month, England, ${monthYear(manifest.coverage.from)} to ${monthYear(manifest.coverage.to)}.`,
            encoding: 'One point per month, joined in order. The shaded span marks March 2020 to March 2021, declared in advance as COVID-19 disruption.',
            conclude: ['The level before, during and after the disruption, and the month-to-month swings.'],
            cannot: ['Why admissions changed. Recording practice, including same-day emergency care, may have changed too.', 'Anything about individual people: these are counts of admissions.'],
            limits: ['Values as revised in the file used, not as first published.', 'England, provider basis.'],
          }}
          table={{
            caption: 'Emergency admissions by month',
            columns: ['Month', 'Admissions', 'Per day'],
            rows: points.map((p) => [monthYear(p.period), p.count, p.perDay]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: 'wardline-emergency-admissions-monthly.csv',
            header: ['month', 'emergency_admissions', 'per_day'],
            rows: points.map((p) => [p.period, p.count, p.perDay]),
            meta: [...scope],
          }}
        >
          <LineChart
            series={[{ id: 'ea', label: measure === 'per_day' ? 'Daily rate' : 'Monthly total', role: 's1', points: points.map((p) => ({ x: p.period, y: measure === 'per_day' ? p.perDay : p.count, id: p.period })) }]}
            xLabel={(p) => monthYear(p)}
            format={fmtInt}
            yTitle={measure === 'per_day' ? 'Admissions per day' : 'Admissions per month'}
            title="Emergency admissions by month, June 2015 onwards"
            zeroBaseline={false}
            dots={false}
            bands={[disruption]}
          />
        </ChartCard>
      </section>

      <section className="wl-section" aria-labelledby="em-recur">
        <h2 id="em-recur" className="wl-section-title">
          Which months run high, year after year?
        </h2>
        <p className="wl-lede-note">
          {`Across ${found.years} years whose trend is not touched by the COVID disruption, `}
          {found.always.above.length > 0 ? `${list(found.always.above.map(monthName))} ran above the moving-average trend every time` : 'no month ran above the trend every time'}
          {found.always.below.length > 0 ? `, and ${list(found.always.below.map(monthName))} ran below it every time` : ''}
          {`. ${monthName(found.lowestMonth.month)} was the quietest month in ${found.lowestMonth.count} of those years.`}
        </p>
        <ChartCard
          figure="FIG 14"
          title="Every month against the trend"
          question="Does the same month sit above or below the trend from one year to the next?"
          source={source}
          explainer={{
            data: 'Each month’s admissions per day compared with a centred 12-month moving average of admissions per day (the trend).',
            encoding: 'Each cell is the percentage difference; the tint repeats it. Incomplete years have no comparison and show a dot.',
            conclude: ['Which months are repeatedly above or below the trend, once the rise or fall in level is taken out.'],
            cannot: ['That the pattern will continue, or what causes it.'],
            limits: ['Removing the trend hides changes in level (see FIG 13); the first and last six months have no value.', 'Years whose trend touches March 2020 to March 2021 are marked.'],
          }}
          table={{
            caption: 'Difference from the moving-average trend, per cent',
            columns: ['Fiscal year', ...FY_MONTHS.map(monthAbbrev)],
            rows: rows.map((r) => [r.fiscalYear, ...r.cells.map((c) => (c?.index === null || !c ? null : Math.round((c.index - 1) * 1000) / 10))]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtDecimal(v, 1)),
          }}
          exportSpec={{
            filename: 'wardline-emergency-month-index.csv',
            header: ['month', 'fiscal_year', 'per_day', 'trend', 'index_vs_trend'],
            rows: analysis.matrix.map((m) => [m.period, m.fiscal_year, m.per_day, m.trend, m.index]),
            meta: [...scope, ['index', analysis.method]],
          }}
        >
          <YearMonthGrid rows={rows} caption="Emergency admissions: each month against the trend" />
        </ChartCard>

        <ChartCard
          figure="FIG 15"
          title="The typical shape of a year"
          question="On average, which months run high or low, and how consistent is that?"
          source={source}
          controls={<SegmentedControl legend="Years" options={YEAR_OPTIONS} value={years} onChange={setYears} />}
          explainer={{
            data: `The mean, lowest and highest difference from the trend for each month, over ${yearsLabel}.`,
            encoding: 'Dot: mean across years. Line: lowest to highest year. Number under a month: in how many years it was above average.',
            conclude: ['Months that were above or below average in all or most of the years shown.'],
            cannot: ['Statistical significance: no test is applied.', 'Causes, or what will happen next year.'],
            limits: [`${profile[0]?.years ?? 0} years is a short record.`, 'Switching to all years shows how much the COVID disruption moves the picture.'],
          }}
          table={{
            caption: `Month profile over ${yearsLabel}`,
            columns: ['Month', 'Mean %', 'Lowest %', 'Highest %', 'Years above average'],
            rows: profile.map((p) => [monthName(p.month), Math.round((p.mean - 1) * 1000) / 10, Math.round((p.min - 1) * 1000) / 10, Math.round((p.max - 1) * 1000) / 10, `${p.years_above_1} of ${p.years}`]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtDecimal(v, 1)),
          }}
          exportSpec={{
            filename: `wardline-emergency-month-profile-${years}.csv`,
            header: ['month', 'mean_index', 'min_index', 'max_index', 'years_above_average', 'years'],
            rows: profile.map((p) => [p.month, p.mean, p.min, p.max, p.years_above_1, p.years]),
            meta: [...scope, ['years', years === 'primary' ? analysis.primary_years.join(' ') : analysis.all_complete_years.join(' ')]],
          }}
        >
          <ProfileRange
            title="Month-of-year profile of emergency admissions"
            points={profile.map((p) => ({ key: String(p.month), label: monthAbbrev(p.month), mean: p.mean, min: p.min, max: p.max, above: p.years_above_1, years: p.years }))}
          />
        </ChartCard>
      </section>

      <section className="wl-section" aria-labelledby="em-seasons">
        <h2 id="em-seasons" className="wl-section-title">
          Seasons: is winter the busiest?
        </h2>
        <p className="wl-lede-note">
          Meteorological seasons, with December counted in the following winter. Each season’s admissions are compared with what the moving-average trend gives for the same days, so growth during a year is not mistaken for a season.
        </p>
        <div className="wl-tablewrap wl-tablewrap--narrow" tabIndex={0} role="region" aria-label="Season profile table">
          <table className="wl-table">
            <caption>Seasons against the trend, counting only seasons the COVID disruption does not touch</caption>
            <thead>
              <tr>
                <th scope="col">Season</th>
                <th scope="col">Mean difference</th>
                <th scope="col">Range</th>
                <th scope="col">Times above trend</th>
              </tr>
            </thead>
            <tbody>
              {analysis.season_profile.map((s) => (
                <tr key={s.season}>
                  <th scope="row">{seasonName(s.season)}</th>
                  <td className="num">{pctFromIndex(s.mean)}</td>
                  <td className="num">{`${pctFromIndex(s.min)} to ${pctFromIndex(s.max)}`}</td>
                  <td className="num">{`${s.years_above_1} of ${s.years}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="wl-section" aria-labelledby="em-limits">
        <h2 id="em-limits" className="wl-section-title">
          What this cannot show
        </h2>
        <ul className="wl-limits">
          {manifest.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="wl-lede-note">
          Source file <code>{manifest.source.filename}</code>, SHA-256 <code>{`${manifest.source.sha256.slice(0, 16)}…`}</code>, {manifest.source.licence}.
        </p>
      </section>
    </>
  );
}
