import { useState, type ComponentType, type ReactNode } from 'react';
import { ButterflyChart } from '../../charts/ButterflyChart';
import { LineChart } from '../../charts/LineChart';
import { MonthlyRhythmChart, type RhythmMode } from '../../charts/MonthlyRhythmChart';
import { SeasonalClock } from '../../charts/SeasonalClock';
import { StackedBars } from '../../charts/StackedBars';
import { SegmentedControl } from '../../components/SegmentedControl';
import type { Dataset } from '../../data/dataset';
import type { SeriesBundle } from '../../data/series';
import { YearMonthGrid } from '../../charts/YearMonthGrid';
import { findings, gridRows } from '../emergency/model';
import { forecastSentence, seasonalSentence } from '../emergency/SeriesNote';
import { splitMonths } from '../forecast/model';
import { fmtInt, fmtPercent, fmtSignedPercent, fyStamp, monthLong, monthYear, MISSING } from '../../lib/format';
import {
  ageSexRows,
  annualSeries,
  extremeMonth,
  forecastReadiness,
  headlines,
  methodMonthly,
  monthlyRhythm,
  type AgeSexRow,
  type AnnualPoint,
  type ForecastReadiness,
  type Headline,
  type MethodMonth,
  type Rhythm,
} from '../models';

/** Everything a slide needs, computed once from the verified bundle. Slides never hold a result of their own. */
export interface Ctx {
  ds: Dataset;
  fy: string;
  stamp: string;
  rhythm: Rhythm;
  heads: Headline[];
  fae: AnnualPoint[];
  fce: AnnualPoint[];
  methods: MethodMonth[];
  age: AgeSexRow[];
  readiness: ForecastReadiness;
  /** The second series (ADR-020), when it has loaded and verified; slides fall back to the HES-only wording without it. */
  series: SeriesBundle | null;
}

export function buildCtx(ds: Dataset, series: SeriesBundle | null = null): Ctx {
  return {
    ds,
    series,
    fy: ds.fiscalYear,
    stamp: fyStamp(ds.fiscalYear),
    rhythm: monthlyRhythm(ds),
    heads: headlines(ds),
    fae: annualSeries(ds, { table: 'ST1', measure: 'FAE', dimension: 'total' }),
    fce: annualSeries(ds, { table: 'ST1', measure: 'FCE', dimension: 'total' }),
    methods: methodMonthly(ds),
    age: ageSexRows(ds, 'ST2', 'FCE'),
    readiness: forecastReadiness(ds),
  };
}

export interface Chapter {
  n: number;
  title: string;
  /** Seconds on this slide in the 3-, 5- and 10-minute routes. 0 = not in that route. Each column sums to its route length. */
  seconds: readonly [number, number, number];
  /** Presenter notes. Functions, so any number quoted comes from the loaded data. */
  notes: (c: Ctx) => string[];
  Slide: ComponentType<{ ctx: Ctx }>;
}

const num = (v: number | null): string => (v === null ? MISSING : fmtInt(v));
const mode: Record<RhythmMode, string> = { count: 'Per month', per_day: 'Per calendar day' };
const MODE_OPTIONS = [
  { value: 'count', label: mode.count },
  { value: 'per_day', label: mode.per_day },
] as const;

function Big({ children, label }: { children: ReactNode; label: string }) {
  return (
    <p className="wl-pres__big">
      <span className="wl-pres__bignum num">{children}</span>
      <span className="wl-pres__biglab">{label}</span>
    </p>
  );
}

/** Chart region: tagged so the presentation's arrow-key shortcuts leave chart keyboard navigation alone. */
function Stage({ children, note }: { children: ReactNode; note?: string }) {
  return (
    <div className="wl-pres__chart wl-chart" data-tone="dark" data-interactive="true">
      {children}
      {note && <p className="wl-pres__chartnote">{note}</p>}
    </div>
  );
}

function Intro({ ctx }: { ctx: Ctx }) {
  return (
    <div className="wl-pres__center">
      <p className="wl-pres__kicker">Research edition</p>
      <p className="wl-pres__title">Wardline</p>
      <p className="wl-pres__lede">Hospital admissions in England: what the published NHS data shows, and what it cannot.</p>
      <p className="wl-pres__meta">
        NHS England Hospital Episode Statistics, {ctx.stamp} · {ctx.ds.manifest.source.licence}
      </p>
    </div>
  );
}

function Problem({ ctx }: { ctx: Ctx }) {
  return (
    <div className="wl-pres__cols">
      <div>
        <p className="wl-pres__kicker">Assigned topic</p>
        <p className="wl-pres__statement">Analysis of Hospital Admission Data for Identifying Patient Trends and Seasonal Healthcare Demand Patterns</p>
      </div>
      <ul className="wl-pres__list">
        <li>How has admitted hospital activity changed over the years published?</li>
        <li>How does activity differ between months, and is that a pattern or just month length?</li>
        <li>Which groups appear in the published episode counts?</li>
        <li>What does {ctx.stamp} evidence not allow us to say?</li>
      </ul>
    </div>
  );
}

function Why({ ctx }: { ctx: Ctx }) {
  const [fae, fce] = ctx.heads;
  return (
    <div className="wl-pres__cols">
      <div>
        <Big label={`finished admission episodes in England, ${ctx.stamp}`}>{num(fae?.value ?? null)}</Big>
        <Big label="finished consultant episodes (a different measure)">{num(fce?.value ?? null)}</Big>
      </div>
      <ul className="wl-pres__list">
        <li>Beds, staff and theatre time are planned against how much care is delivered, and when.</li>
        <li>Published counts show the volume of admitted care; they are not a measure of need.</li>
        <li>Counts are episodes, not unique patients.</li>
      </ul>
    </div>
  );
}

function Source({ ctx }: { ctx: Ctx }) {
  const s = ctx.ds.manifest.source;
  return (
    <dl className="wl-pres__facts">
      <div>
        <dt>Publication</dt>
        <dd>{s.publication_title}</dd>
      </div>
      <div>
        <dt>Released</dt>
        <dd>{s.release_date}</dd>
      </div>
      <div>
        <dt>Licence</dt>
        <dd>{s.licence}</dd>
      </div>
      <div>
        <dt>File fingerprint (SHA-256)</dt>
        <dd className="wl-pres__mono">{s.sha256.slice(0, 16)}…</dd>
      </div>
      <div>
        <dt>Retrieved</dt>
        <dd>{s.accessed_utc ?? 'not recorded'}</dd>
      </div>
      <div>
        <dt>Release status</dt>
        <dd>{ctx.ds.manifest.release_status_verified ? 'verified' : 'not verified: whether NHS England treats it as final is unconfirmed'}</dd>
      </div>
    </dl>
  );
}

function Definitions({ ctx }: { ctx: Ctx }) {
  const m = ctx.ds.definitions.measures;
  return (
    <dl className="wl-pres__defs">
      {(['FAE', 'FCE', 'CC_RECORDS'] as const).map((id) => (
        <div key={id}>
          <dt>{m[id]?.name ?? id}</dt>
          <dd>{m[id]?.gloss}</dd>
        </div>
      ))}
    </dl>
  );
}

function Validation({ ctx }: { ctx: Ctx }) {
  const v = ctx.ds.validation;
  const gaps = v.assertions.filter((a) => a.status === 'documented_gap');
  return (
    <div className="wl-pres__cols">
      <div>
        <Big label="published values, each tied to a workbook cell">{fmtInt(ctx.ds.observations.length)}</Big>
        <Big label="derived values, each with its formula">{fmtInt(ctx.ds.derived.length)}</Big>
        <Big label={`checks hold · ${v.summary.documented_source_gaps} documented source gaps · ${v.summary.unexpected_failures.length} failures`}>{v.summary.hold}</Big>
      </div>
      <div>
        <p className="wl-pres__kicker">Gaps in the source, reported not corrected</p>
        <ul className="wl-pres__list wl-pres__list--small">
          {gaps.map((g) => (
            <li key={g.id}>{g.detail.split(';')[0]}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Trends({ ctx }: { ctx: Ctx }) {
  return (
    <Stage note="Two different measures, each from zero. The dip is 2020-21; the source does not give a cause.">
      <LineChart
        title="Annual finished admission episodes and finished consultant episodes, England"
        yTitle="Episodes per year"
        zeroBaseline
        xLabel={(x) => fyStamp(x)}
        format={fmtInt}
        series={[
          { id: 'fae', label: 'FAE (admissions)', role: 'hi', points: ctx.fae.map((p) => ({ x: p.period, y: p.value, id: p.id })) },
          { id: 'fce', label: 'FCE (consultant episodes)', role: 's2', dashed: true, points: ctx.fce.map((p) => ({ x: p.period, y: p.value, id: p.id })) },
        ]}
      />
    </Stage>
  );
}

/** True on a laptop or projector screen, where a full-size chart would push the slide's text out of sight. */
const shortScreen = (): boolean => window.innerHeight < 900;

function Monthly({ ctx }: { ctx: Ctx }) {
  const [m, setM] = useState<RhythmMode>('count');
  const [selected, setSelected] = useState<string | null>(null);
  const lowC = extremeMonth(ctx.rhythm.months, 'rankCount', 'lowest');
  const lowD = extremeMonth(ctx.rhythm.months, 'rankPerDay', 'lowest');
  return (
    <div className="wl-pres__stack">
      <SegmentedControl legend="Measure" options={MODE_OPTIONS} value={m} onChange={setM} />
      <Stage note={`Within-year view of one fiscal year: it cannot show that the pattern recurs.${lowC && lowD && lowC.month !== lowD.month ? ` By count ${monthLong(lowC.month)} is lowest; per calendar day it is ${monthLong(lowD.month)}.` : ''}`}>
        <MonthlyRhythmChart data={ctx.rhythm.months} mode={m} selected={selected} onSelect={setSelected} meanPerDay={ctx.rhythm.meanPerDay?.value ?? null} maxHeight={Math.max(220, Math.min(380, Math.round(window.innerHeight * 0.32)))} />
      </Stage>
      {ctx.series && <p className="wl-pres__body">{seasonalSentence(ctx.series)}</p>}
    </div>
  );
}

function Demographics({ ctx }: { ctx: Ctx }) {
  return (
    <Stage note="Finished consultant episodes by age band; counts of episodes, not people. Unknown age is shown apart.">
      <ButterflyChart
        title="Finished consultant episodes by age band, males left and females right"
        row={shortScreen() ? 18 : 22}
        leftLabel="Male"
        rightLabel="Female"
        unit="FCEs"
        rows={ctx.age.map((r) => ({ label: r.band === 'unknown' ? 'Unknown' : r.band, left: r.male, right: r.female, total: r.total, share: null, ...(r.band === 'unknown' ? { detached: true } : {}) }))}
      />
    </Stage>
  );
}

function Pathways({ ctx }: { ctx: Ctx }) {
  return (
    <Stage note="Elective plus emergency alone do not reach the monthly total; the published Other column completes it. What Other contains is not defined in the workbook.">
      <StackedBars data={ctx.methods} visible={{ elective: true, emergency: true, other: true }} />
    </Stage>
  );
}

function ThreeD({ ctx }: { ctx: Ctx }) {
  const [m, setM] = useState<RhythmMode>('count');
  const years = ctx.series?.analysis.all_complete_years.length ?? 0;
  return (
    <div className="wl-pres__cols">
      <div>
        <p className="wl-pres__statement">No 3D view is shown, and that is deliberate.</p>
        <p className="wl-pres__body">
          Hospital episodes have {ctx.readiness.annualCycles} year of monthly values: one row, not a surface.
          {ctx.series ? ` The emergency series has ${years} complete years, which could be drawn as a terrain, but the sharp 2020 fall would dominate it and the few-per-cent monthly differences that matter would be unreadable in perspective.` : ''}
        </p>
        <p className="wl-pres__body">{ctx.series ? 'The year by month grid shows the same two dimensions with every value readable.' : 'The same values appear in 2D on the right and in the Seasonal atlas.'}</p>
      </div>
      <div className="wl-pres__stack">
        {ctx.series ? (
          <YearMonthGrid rows={gridRows(ctx.series.analysis)} caption="Emergency admissions: each month against the trend" />
        ) : (
          <>
            <SegmentedControl legend="Measure" options={MODE_OPTIONS} value={m} onChange={setM} />
            <Stage>
              <SeasonalClock data={ctx.rhythm.months} mode={m} selected={null} onSelect={() => undefined} />
            </Stage>
          </>
        )}
      </div>
    </div>
  );
}

function Method({ ctx }: { ctx: Ctx }) {
  const r = ctx.readiness;
  if (ctx.series) return <MethodEvaluated ctx={ctx} series={ctx.series} />;
  return (
    <div className="wl-pres__stack">
      <p className="wl-pres__statement">{r.ready ? 'Enough history, but the models are not part of this build.' : `Forecast not run: ${r.availableMonths} of ${r.requiredMonths} months available.`}</p>
      <div className="wl-timeline wl-timeline--pres" role="img" aria-label={`${r.availableMonths} of ${r.requiredMonths} months available`}>
        {Array.from({ length: r.requiredMonths }, (_, i) => (
          <span key={i} className="wl-timeline__cell" data-phase={i < r.requiredMonths - 12 ? 'train' : i < r.requiredMonths - 6 ? 'tune' : 'test'} data-have={i < r.availableMonths ? 'true' : undefined} />
        ))}
      </div>
      <ol className="wl-pres__list wl-pres__list--small">
        <li>Train on early months, tune on a middle window, test once on the last window.</li>
        <li>Beat simple baselines (same month last year, moving average) or do not show the model.</li>
        <li>Report plain error measures and say when no interval can be justified.</li>
      </ol>
    </div>
  );
}

function MethodEvaluated({ ctx, series }: { ctx: Ctx; series: SeriesBundle }) {
  const f = series.forecast;
  const hold = (id: string): string => fmtInt(f.scores[id]?.holdout.pooled.mae ?? 0);
  return (
    <div className="wl-pres__stack">
      <p className="wl-pres__statement">{forecastSentence(series)}</p>
      <figure className="wl-split" aria-label="How the months were used">
        <ol>
          {splitMonths(series).map((s) => (
            <li key={s.id} data-part={s.id} style={{ flexGrow: s.months }}>
              <strong>{s.label}</strong>
              <span>{`${monthYear(s.from)} to ${monthYear(s.to)}`}</span>
              <span className="num">{`${s.months} months`}</span>
            </li>
          ))}
        </ol>
      </figure>
      <ol className="wl-pres__list wl-pres__list--small">
        <li>{`Six candidates, fixed before any error was computed; average holdout error ${hold(f.selected)} admissions for the chosen one, ${hold('M1')} for seasonal naive.`}</li>
        <li>{`The empirical error range held ${f.error_range.holdout_covered} of ${f.error_range.holdout_n} holdout values, so it is not a calibrated interval.`}</li>
        <li>{`Hospital episodes are still not forecast: ${ctx.readiness.availableMonths} of ${ctx.readiness.requiredMonths} months.`}</li>
      </ol>
    </div>
  );
}

function Findings({ ctx }: { ctx: Ctx }) {
  const [fae] = ctx.heads;
  const lowC = extremeMonth(ctx.rhythm.months, 'rankCount', 'lowest');
  const lowD = extremeMonth(ctx.rhythm.months, 'rankPerDay', 'lowest');
  const high = extremeMonth(ctx.rhythm.months, 'rankCount', 'highest');
  const total = ctx.ds.find({ table: 'ST1', measure: 'FAE', dimension: 'total', period: ctx.fy })[0];
  const emergency = ctx.ds.find({ table: 'ST1', measure: 'FAE', dimension: 'admission_method', period: ctx.fy, categories: { admission_method: 'emergency' } })[0];
  const share = total?.status === 'observed' && emergency?.status === 'observed' && total.value !== null && emergency.value !== null ? emergency.value / total.value : null;
  return (
    <ol className="wl-pres__findings">
      <li>
        <strong>{num(fae?.value ?? null)}</strong> finished admission episodes in {ctx.stamp}
        {fae?.changePct?.value != null && fae.prev ? `, ${fmtSignedPercent(fae.changePct.value, Math.abs(fae.changePct.value) < 0.1 ? 2 : 1)} on ${fyStamp(fae.prev.period)}` : ''}.
        <span className="wl-pres__src">{fae ? `${fae.obs.src.sheet}, cell ${fae.obs.src.cell}` : ''}</span>
      </li>
      {lowC && lowD && (
        <li>
          By count <strong>{monthLong(lowC.month)}</strong> is the lowest month ({num(lowC.count)}); per calendar day the lowest is <strong>{monthLong(lowD.month)}</strong> ({num(lowD.perDay)} a day). Month length explains the difference.
          <span className="wl-pres__src">{lowC.src}</span>
        </li>
      )}
      {high && (
        <li>
          <strong>{monthLong(high.month)}</strong> is the highest month by count ({num(high.count)}).
          <span className="wl-pres__src">{high.src}</span>
        </li>
      )}
      {share !== null && (
        <li>
          Emergency admissions were <strong>{fmtPercent(share)}</strong> of the published FAE total.
          <span className="wl-pres__src">Summary table 1</span>
        </li>
      )}
      {ctx.series && <SeriesFinding series={ctx.series} />}
    </ol>
  );
}

function SeriesFinding({ series }: { series: SeriesBundle }) {
  const f = findings(series.analysis);
  const autumn = f.seasonsAbove.find((s) => s.season.startsWith('Autumn'));
  const summer = f.seasonsAbove.find((s) => s.season.startsWith('Summer'));
  if (!autumn || !summer) return null;
  return (
    <li>
      In the separate emergency series, summer ran below the trend in <strong>{`${summer.years - summer.yearsAbove} of ${summer.years}`}</strong> summers and autumn above it in {`${autumn.yearsAbove} of ${autumn.years}`}.
      <span className="wl-pres__src">A&amp;E monthly series, not HES</span>
    </li>
  );
}

function Limits({ ctx }: { ctx: Ctx }) {
  const r = ctx.readiness;
  const items = [
    ['Recurring seasonality of hospital episodes', `${r.annualCycles} year of monthly data; ${r.requiredMonths / 12} needed`],
    ['Forecast of hospital episodes', `${r.availableMonths} of ${r.requiredMonths} months`],
    ...(ctx.series ? ([['A better forecast than seasonal naive', 'the chosen model did not beat it on the final months']] as const) : []),
    ['Treatment specialty', 'tables not retrieved'],
    ['Regional or provider detail', 'England-level totals only'],
    ['Unique patients', 'the source counts episodes'],
  ] as const;
  return (
    <div className="wl-pres__cols">
      <div>
        <p className="wl-pres__kicker">Not shown, and why</p>
        <ul className="wl-pres__list">
          {items.map(([name, why]) => (
            <li key={name}>
              <strong>{name}</strong>: {why}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="wl-pres__kicker">Also</p>
        <ul className="wl-pres__list wl-pres__list--small">
          {ctx.ds.manifest.limitations.slice(0, 3).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Conclusion({ ctx }: { ctx: Ctx }) {
  return (
    <div className="wl-pres__cols">
      <div>
        <p className="wl-pres__kicker">What we can say</p>
        <ul className="wl-pres__list">
          <li>How much admitted activity England recorded in {ctx.stamp}, and how it moved over ten years.</li>
          <li>How months compare within one year, and why month length matters.</li>
          {ctx.series && <li>Which months run high year after year in emergency admissions, a separate measure.</li>}
          <li>The Data inspector traces HES figures. The A&E bundle records its own source cells.</li>
        </ul>
      </div>
      <div>
        <p className="wl-pres__kicker">Next, when the data arrives</p>
        <ul className="wl-pres__list">
          <li>Retrieve {ctx.readiness.requiredMonths / 12} monthly years of hospital episodes to test recurrence there.</li>
          <li>Then forecast episodes with the same protocol; check the emergency forecast against new months.</li>
          <li>Specialty and regional tables, if licensed and retrievable.</li>
        </ul>
      </div>
    </div>
  );
}

export const CHAPTERS: readonly Chapter[] = [
  { n: 1, title: 'Project introduction', seconds: [20, 20, 30], notes: (c) => [`Introduce Wardline as an educational research project on NHS England's published hospital activity (${c.stamp}).`, 'It is not clinical software and not endorsed by NHS England.'], Slide: Intro },
  { n: 2, title: 'Assigned problem statement', seconds: [0, 20, 40], notes: () => ['Read the assigned topic exactly.', 'The four questions are what the rest of the demonstration answers, including the one about limits.'], Slide: Problem },
  { n: 3, title: 'Why hospital activity matters', seconds: [0, 15, 40], notes: (c) => [`FAE and FCE are different measures: ${num(c.heads[0]?.value ?? null)} against ${num(c.heads[1]?.value ?? null)}.`, 'If asked why FCE is larger: a single admission may involve more than one consultant (the bundle gloss).'], Slide: Why },
  { n: 4, title: 'Official NHS data source', seconds: [20, 25, 40], notes: (c) => [`Say where it comes from: ${c.ds.manifest.source.publication_title}, released ${c.ds.manifest.source.release_date}.`, 'Open Government Licence. The fingerprint shows the file was not altered. Whether NHS England calls it final is unconfirmed.'], Slide: Source },
  { n: 5, title: 'Dataset definitions', seconds: [0, 0, 35], notes: () => ['These are Wardline glosses, not NHS quotations: the official definitions page could not be retrieved.', 'Stress: episodes are not patients.'], Slide: Definitions },
  { n: 6, title: 'Data cleaning and validation', seconds: [0, 25, 50], notes: (c) => [`${fmtInt(c.ds.observations.length)} published values and ${fmtInt(c.ds.derived.length)} derived values; every derived value stores its formula.`, 'The four gaps are differences between published figures. We report them; we do not adjust them.', 'Missing, suppressed and not-applicable cells never become zero.'], Slide: Validation },
  { n: 7, title: 'Historical activity trends', seconds: [0, 20, 45], notes: () => ['Use the chart: hover or arrow through the years.', 'The fall in 2020-21 is visible; the source does not explain it and neither do we.'], Slide: Trends },
  { n: 8, title: 'Monthly and seasonal patterns', seconds: [45, 45, 70], notes: (c) => { const l = extremeMonth(c.rhythm.months, 'rankCount', 'lowest'); const d = extremeMonth(c.rhythm.months, 'rankPerDay', 'lowest'); return [l && d ? `Switch between per month and per calendar day: ${monthLong(l.month)} is lowest by count but ${monthLong(d.month)} is lowest per day.` : 'Switch between per month and per calendar day.', 'Formula: monthly activity divided by calendar days.', 'This is a within-year view. One year of hospital episodes cannot show recurring seasonality.', ...(c.series ? [`Then, clearly as a different measure: ${seasonalSentence(c.series)}`] : [])]; }, Slide: Monthly },
  { n: 9, title: 'Patient demographic findings', seconds: [0, 20, 45], notes: () => ['Age and sex are published for FCEs.', 'The Male and Female columns add to less than the headline total. The source does not say why, so offer no reason.'], Slide: Demographics },
  { n: 10, title: 'Specialty or admission-pathway analysis', seconds: [0, 0, 35], notes: () => ['Specialty tables were not retrieved, so this is the admission-method view.', 'Other is published in the monthly table and completes the total; its contents are not defined in the workbook.'], Slide: Pathways },
  { n: 11, title: 'Interactive 3D visualization', seconds: [0, 0, 25], notes: (c) => ['Say plainly that 3D was investigated and not built.', c.series ? 'For emergency admissions a surface is possible, but the COVID fall would dominate it; the grid shows the same data exactly.' : `${c.readiness.annualCycles} year of monthly values is one row, not a surface.`], Slide: ThreeD },
  { n: 12, title: 'Explainable AI methodology', seconds: [0, 30, 30], notes: (c) => c.series ? [forecastSentence(c.series), 'Explain: baselines first, rolling origins, choose on development only, read the holdout once.', 'If asked why the baseline won: the year-on-year level stopped growing in the holdout, which suits repeating last year. That is a reading, not tested; one series, 12 months.'] : [`The forecast is not run: ${c.readiness.availableMonths} of ${c.readiness.requiredMonths} months.`, 'Explain the design (train, tune, test once; baselines first) as a plan, not a result.'], Slide: Method },
  { n: 13, title: 'Verified research findings', seconds: [45, 35, 45], notes: () => ['Each finding names its source. The monthly episode findings carry a workbook cell: offer to trace one in the Data inspector.', 'The emergency-series finding comes from the monthly A&E file; its values are in the Emergency demand tables.'], Slide: Findings },
  { n: 14, title: 'Limitations', seconds: [30, 25, 40], notes: () => ['State what is not shown before being asked.', 'Observational data; no causal claims; rates are unadjusted.'], Slide: Limits },
  { n: 15, title: 'Conclusion and future work', seconds: [20, 20, 30], notes: () => ['Close on what can be said and what the next data would unlock.', 'Invite questions; the Methodology view has the explanations.'], Slide: Conclusion },
];

export const ROUTES = [
  { id: '3', index: 0, minutes: 3, label: 'Three-minute emergency demonstration' },
  { id: '5', index: 1, minutes: 5, label: 'Five-minute standard demonstration' },
  { id: '10', index: 2, minutes: 10, label: 'Ten-minute detailed technical walkthrough' },
] as const;
export type RouteId = (typeof ROUTES)[number]['id'];

/** The chapters in a route, with the seconds each gets in that route. */
export function chaptersFor(route: RouteId): { chapter: Chapter; seconds: number }[] {
  const index = ROUTES.find((r) => r.id === route)?.index ?? 1;
  return CHAPTERS.flatMap((chapter) => {
    const seconds = chapter.seconds[index];
    return seconds > 0 ? [{ chapter, seconds }] : [];
  });
}
