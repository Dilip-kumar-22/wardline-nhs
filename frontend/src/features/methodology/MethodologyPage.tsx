import { useId, useMemo, useState } from 'react';
import { DataGate } from '../../components/DataGate';
import type { Dataset } from '../../data/dataset';
import { fmtInt, fmtPercent, fyStamp, monthLong, MISSING } from '../../lib/format';
import { extremeMonth, forecastReadiness, monthlyRhythm, type MonthDatum } from '../models';
import { PipelineFlow } from '../evidence/PipelineFlow';
import { SeriesNote } from '../emergency/SeriesNote';

const SECTIONS = [
  ['d01', 'D01', 'Problem statement'],
  ['d02', 'D02', 'NHS data structure'],
  ['d03', 'D03', 'Acquisition and preprocessing'],
  ['d04', 'D04', 'Validation'],
  ['d05', 'D05', 'Monthly versus daily'],
  ['d06', 'D06', 'Seasonal analysis'],
  ['d07', 'D07', 'Forecasting'],
  ['d08', 'D08', 'Application architecture'],
  ['d09', 'D09', 'Responsible research'],
] as const;

export function MethodologyPage() {
  return <DataGate>{(dataset) => <MethodologyBody ds={dataset} />}</DataGate>;
}

/** Twelve bars from a zero baseline, drawn with CSS (no value is invented; empty slots are empty). */
function MiniBars({ months, label }: { months: readonly MonthDatum[]; label: string }) {
  const max = Math.max(1, ...months.map((m) => m.count ?? 0));
  return (
    <div className="wl-mini" role="img" aria-label={label}>
      {months.map((m) => (
        <span key={m.month} className="wl-mini__bar" data-missing={m.count === null ? 'true' : undefined} style={{ ['--h' as string]: m.count === null ? '0%' : `${((m.count / max) * 100).toFixed(1)}%` }} />
      ))}
    </div>
  );
}

function MethodologyBody({ ds }: { ds: Dataset }) {
  const fy = ds.fiscalYear;
  const stamp = fyStamp(fy);
  const rhythm = useMemo(() => monthlyRhythm(ds), [ds]);
  const readiness = useMemo(() => forecastReadiness(ds), [ds]);
  const { manifest, validation, definitions } = ds;
  const uid = useId();

  // D05 interactive comparison: default to the lowest month by count versus the lowest per calendar day when they differ.
  const [a, setA] = useState<string>(() => extremeMonth(rhythm.months, 'rankCount', 'lowest')?.month ?? rhythm.months[0]?.month ?? '');
  const [b, setB] = useState<string>(() => extremeMonth(rhythm.months, 'rankPerDay', 'lowest')?.month ?? rhythm.months[1]?.month ?? '');
  const monthA = rhythm.months.find((m) => m.month === a);
  const monthB = rhythm.months.find((m) => m.month === b);

  const patientClass = (cls: string) => ds.find({ table: 'ST5', measure: 'FCE', dimension: 'patient_class', period: fy, categories: { patient_class: cls } })[0];
  const ordinary = patientClass('ordinary');
  const dayCase = patientClass('day_case');
  const fae = ds.find({ table: 'ST1', measure: 'FAE', dimension: 'total', period: fy })[0];
  const fce = ds.find({ table: 'ST1', measure: 'FCE', dimension: 'total', period: fy })[0];
  const val = (o: { status: string; value: number | null } | undefined): number | null => (o?.status === 'observed' ? o.value : null);
  const shareOf = (cls: string): number | null => ds.findDerived({ kind: 'share', measure: 'FCE', dimension: 'patient_class', period: fy, categories: { patient_class: cls } })[0]?.value ?? null;
  const gaps = validation.assertions.filter((x) => x.status === 'documented_gap');
  const unavailable = [
    ['Recurring seasonality of hospital episodes', `needs ${readiness.requiredMonths / 12} comparable years of monthly data; this bundle has ${readiness.annualCycles}`],
    ['Same-month year-on-year change of episodes', 'needs monthly values for a second year'],
    ['Forecast of hospital episodes', `needs ${readiness.requiredMonths} continuous months; this bundle has ${readiness.availableMonths}`],
    ['Treatment specialty', 'the specialty tables have not been retrieved'],
    ['Regional or provider geography', 'only England-level totals are in the bundle'],
    ['Unique patients', 'the publication counts episodes; patients cannot be derived from it'],
  ] as const;

  return (
    <>
      <nav className="wl-method-nav" aria-label="Methodology contents">
        <ol>
          {SECTIONS.map(([id, code, title]) => (
            <li key={id}>
              <a href={`#${id}`}>
                <span className="num">{code}</span> {title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <section id="d01" className="wl-section wl-method" aria-labelledby="d01-h">
        <h2 id="d01-h" className="wl-section-title">
          <span className="num">D01</span> Problem statement
        </h2>
        <p className="wl-lede-note">
          Assigned topic: <strong>Analysis of Hospital Admission Data for Identifying Patient Trends and Seasonal Healthcare Demand Patterns.</strong>
        </p>
        <p>
          Hospitals plan beds, staff and theatre time against how much care is delivered and when. Published activity counts show how much admitted care was delivered in each period; looking at them across months, years and groups is a way to ask where demand is concentrated and whether it moves in a pattern. Wardline asks those questions of the NHS England annual Hospital Episode Statistics release ({stamp}) and, for emergency admissions only, of the monthly A&amp;E series, and is strict about what the numbers can and cannot say.
        </p>
        <p>
          What the evidence shows today: England had <strong>{fae?.value == null ? MISSING : fmtInt(fae.value)}</strong> finished admission episodes in {fy}, and activity differs from month to month. For hospital episodes it cannot yet show a repeating seasonal pattern, because only one year of monthly values has been retrieved. The emergency admissions series, a different measure, covers several years and is shown under Emergency demand.
        </p>
      </section>

      <section id="d02" className="wl-section wl-method" aria-labelledby="d02-h">
        <h2 id="d02-h" className="wl-section-title">
          <span className="num">D02</span> NHS data structure
        </h2>
        <div className="wl-nest" role="group" aria-label="How a person, admissions and episodes nest">
          <div className="wl-nest__box wl-nest__box--1">
            <strong>A patient</strong>
            <span>a person. Not counted anywhere in this publication.</span>
            <div className="wl-nest__box wl-nest__box--2">
              <strong>An admission</strong>
              <span>one stay in hospital. A person can have several in a year.</span>
              <div className="wl-nest__box wl-nest__box--3">
                <strong>Episodes</strong>
                <span>periods of care under one consultant. A single admission may involve more than one consultant, so it can contain several. Finished consultant episodes (FCEs) count these.</span>
              </div>
            </div>
          </div>
        </div>
        <p>
          In {fy}, FCEs ({fce?.value == null ? MISSING : fmtInt(fce.value)}) outnumber FAEs ({fae?.value == null ? MISSING : fmtInt(fae.value)}), which is what you would expect if some admissions contain more than one consultant episode. Counts are therefore <strong>episodes, never unique patients</strong>.
        </p>
        <dl className="wl-defs">
          {Object.entries(definitions.measures).map(([id, m]) => (
            <div key={id}>
              <dt>
                {m.name} <span className="wl-defs__id">{id}</span>
              </dt>
              <dd>
                {m.gloss}
                {m.not.length > 0 && <span className="wl-defs__not"> Not: {m.not.join('; ')}.</span>}
              </dd>
            </div>
          ))}
        </dl>
        <p className="wl-lede-note">
          These are Wardline&apos;s plain-language glosses, not quotations: NHS England&apos;s own definitions page could not be retrieved (blocker B-1), so exact official wording is pending.
        </p>
        <p>
          <strong>Ordinary and day case.</strong> The publication splits episodes into &ldquo;{definitions.categories.patient_class?.ordinary ?? 'ordinary'}&rdquo; and &ldquo;{definitions.categories.patient_class?.day_case ?? 'day case'}&rdquo;; NHS England&apos;s fuller wording of the two was not retrieved. In {fy} the published FCE counts were {val(ordinary) === null ? MISSING : fmtInt(val(ordinary) ?? 0)} ordinary ({shareOf('ordinary') === null ? MISSING : fmtPercent(shareOf('ordinary') ?? 0)}) and {val(dayCase) === null ? MISSING : fmtInt(val(dayCase) ?? 0)} day case ({shareOf('day_case') === null ? MISSING : fmtPercent(shareOf('day_case') ?? 0)}).
        </p>
      </section>

      <section id="d03" className="wl-section wl-method" aria-labelledby="d03-h">
        <h2 id="d03-h" className="wl-section-title">
          <span className="num">D03</span> Acquisition and preprocessing
        </h2>
        <p className="wl-lede-note">From the published workbook to the numbers on screen. The counts below are read from the loaded bundle.</p>
        <PipelineFlow ds={ds} />
      </section>

      <section id="d04" className="wl-section wl-method" aria-labelledby="d04-h">
        <h2 id="d04-h" className="wl-section-title">
          <span className="num">D04</span> Validation
        </h2>
        <ul className="wl-bullets">
          <li>
            <strong>Schema validation.</strong> The pipeline checks each table&apos;s headers and row labels against an explicit layout; a browser-side contract check validates every row again before drawing.
          </li>
          <li>
            <strong>Duplicate detection.</strong> Every observation has a unique id built from its table, measure, dimension, period and categories; a duplicate id is refused.
          </li>
          <li>
            <strong>Reconciliation.</strong> {validation.summary.assertions} checks compare published totals with the sums of their parts: {validation.summary.hold} hold, {validation.summary.documented_source_gaps} are documented gaps in the source, {validation.summary.unexpected_failures.length} unexpected failures.
          </li>
          <li>
            <strong>Checksums.</strong> The source file&apos;s SHA-256 ({manifest.source.sha256.slice(0, 12)}…) and each bundle file&apos;s SHA-256 are checked before use.
          </li>
          <li>
            <strong>Mutation tests.</strong> The tests change one value at a time and require validation to fail (<code>pipeline/tests/test_validate.py</code>), so a check that never fails would be caught.
          </li>
        </ul>
        <h3 className="wl-method__sub">Source discrepancies, reported not corrected</h3>
        <div className="wl-gaps">
          {gaps.map((g) => (
            <section key={g.id} className="wl-gap-card" aria-label={g.id}>
              <p className="wl-gap-card__tag">Documented source gap · {g.id}</p>
              <h3>{g.description.replace(/^documented source gap:\s*/i, '')}</h3>
              <p>{g.detail}</p>
            </section>
          ))}
        </div>
      </section>

      <section id="d05" className="wl-section wl-method" aria-labelledby="d05-h">
        <h2 id="d05-h" className="wl-section-title">
          <span className="num">D05</span> Monthly versus daily
        </h2>
        <p className="wl-formula" role="math" aria-label="Mean daily activity equals monthly activity divided by the number of calendar days">
          Mean daily activity = Monthly activity ÷ Number of calendar days
        </p>
        <p>Choose any two months of {fy}. A longer month has more days to fill, so it usually has a larger count even when each day is no busier.</p>
        <div className="wl-compare">
          {(
            [
              ['A', a, setA, monthA],
              ['B', b, setB, monthB],
            ] as const
          ).map(([key, value, set, m]) => (
            <div key={key} className="wl-compare__col">
              <label className="wl-field" htmlFor={`${uid}-${key}`}>
                <span>Month {key}</span>
                <select
                  id={`${uid}-${key}`}
                  value={value}
                  onChange={(e) => {
                    set(e.target.value);
                  }}
                >
                  {rhythm.months.map((x) => (
                    <option key={x.month} value={x.month}>
                      {monthLong(x.month)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="wl-compare__sum">
                <span className="num">{m?.count == null ? MISSING : fmtInt(m.count)}</span> ÷ <span className="num">{m?.days ?? MISSING}</span> days = <strong className="num">{m?.perDay == null ? MISSING : fmtInt(m.perDay)}</strong> a day
              </p>
              <p className="wl-compare__src">Count from {m?.src ?? MISSING}; days and rate computed by the pipeline.</p>
            </div>
          ))}
        </div>
        <p className="wl-callout" aria-live="polite">
          {monthA?.count != null && monthB?.count != null && monthA.perDay != null && monthB.perDay != null && monthA.month !== monthB.month ? (
            <>
              By count, <strong>{monthLong(monthA.count >= monthB.count ? monthA.month : monthB.month)}</strong> is higher. Per calendar day, <strong>{monthA.perDay === monthB.perDay ? 'they are equal' : monthLong(monthA.perDay > monthB.perDay ? monthA.month : monthB.month)}</strong>
              {monthA.perDay === monthB.perDay ? '' : ' is higher'}.{' '}
              {(monthA.count >= monthB.count) !== (monthA.perDay > monthB.perDay) ? 'Month length reverses the order.' : 'Month length does not change the order for this pair.'}
            </>
          ) : (
            'Choose two different months with published values.'
          )}
        </p>
      </section>

      <section id="d06" className="wl-section wl-method" aria-labelledby="d06-h">
        <h2 id="d06-h" className="wl-section-title">
          <span className="num">D06</span> Seasonal analysis
        </h2>
        <p>
          A <strong>within-year pattern</strong> is how one year&apos;s months differ from each other. <strong>Recurring seasonality</strong> is the same shape appearing year after year. The first can be seen in one year; the second cannot, because nothing is there to repeat.
        </p>
        <div className="wl-lanes" role="group" aria-label="Years of monthly data: one retrieved, others not">
          <div className="wl-lane">
            <span className="wl-lane__label">FY {fy} · retrieved</span>
            <MiniBars months={rhythm.months} label={`Monthly FAE for ${fy}, bars from zero`} />
          </div>
          {Array.from({ length: Math.max(0, readiness.requiredMonths / 12 - readiness.annualCycles) }, (_, i) => (
            <div key={i} className="wl-lane wl-lane--empty">
              <span className="wl-lane__label">Another year · not retrieved</span>
              <div className="wl-lane__empty">no data: not estimated</div>
            </div>
          ))}
        </div>
        <p className="wl-lede-note">
          The empty lanes are what recurrence of hospital episodes needs. They stay empty until the monthly files are retrieved from NHS England; Wardline does not fill them. See the Seasonal atlas for the within-year views.
        </p>
        <SeriesNote kind="seasonal" />
      </section>

      <section id="d07" className="wl-section wl-method" aria-labelledby="d07-h">
        <h2 id="d07-h" className="wl-section-title">
          <span className="num">D07</span> Forecasting
        </h2>
        <p>
          A forecast is judged on months the model has not seen. The design is: train on early months, tune on a middle window, then test once on the last window; compare against simple baselines (same month last year, moving average); report plain error measures. For hospital episodes, shown below, nothing has been run.
        </p>
        <div className="wl-timeline" role="group" aria-label={`Forecast readiness: ${readiness.availableMonths} of ${readiness.requiredMonths} months available`}>
          {Array.from({ length: readiness.requiredMonths }, (_, i) => {
            const phase = i < readiness.requiredMonths - 12 ? 'train' : i < readiness.requiredMonths - 6 ? 'tune' : 'test';
            return <span key={i} className="wl-timeline__cell" data-phase={phase} data-have={i < readiness.availableMonths ? 'true' : undefined} />;
          })}
        </div>
        <p className="wl-timeline__key">
          <span>Filled = a month we have ({readiness.availableMonths})</span>
          <span>Dashed = a month still needed ({Math.max(0, readiness.requiredMonths - readiness.availableMonths)})</span>
          <span>Planned split: train, then tune (6), then test (6)</span>
        </p>
        <p className="wl-callout">
          {readiness.ready ? 'The monthly history is long enough, but the forecasting models are not part of this build.' : `Hospital episodes. Not ready: ${readiness.availableMonths} of the ${readiness.requiredMonths} months required. No forecast, interval or accuracy figure for them is shown.`}
        </p>
        <SeriesNote kind="forecast" />
      </section>

      <section id="d08" className="wl-section wl-method" aria-labelledby="d08-h">
        <h2 id="d08-h" className="wl-section-title">
          <span className="num">D08</span> Application architecture
        </h2>
        <ol className="wl-arch" aria-label="Data flows from the pipeline to the screen">
          <li>
            <strong>Python pipeline</strong>
            <span>
              <code>pipeline/wardline/</code>: ingest, normalize, derive, validate, export
            </span>
          </li>
          <li>
            <strong>Analytical bundle</strong>
            <span>
              <code>frontend/public/data/official/</code>: {manifest.files.length} JSON files + manifest, {fmtInt(ds.observations.length)} published and {fmtInt(ds.derived.length)} derived rows
            </span>
          </li>
          <li>
            <strong>Verified loader</strong>
            <span>
              <code>frontend/src/data/</code>: SHA-256 check, schema validation, selectors
            </span>
          </li>
          <li>
            <strong>View-models</strong>
            <span>
              <code>frontend/src/features/models.ts</code>: arrange rows for charts; no analytics here
            </span>
          </li>
          <li>
            <strong>Visualisation engine</strong>
            <span>
              <code>frontend/src/charts/</code>: SVG charts with keyboard, table and CSV alternatives
            </span>
          </li>
        </ol>
        <p className="wl-lede-note">The pipeline computes; the browser verifies and draws. Nothing is computed from a typed-in number, and there is no server.</p>
      </section>

      <section id="d09" className="wl-section wl-method" aria-labelledby="d09-h">
        <h2 id="d09-h" className="wl-section-title">
          <span className="num">D09</span> Responsible research
        </h2>
        <ul className="wl-bullets">
          <li>
            <strong>Provenance.</strong> Every hospital episode figure traces to a workbook cell or a stored formula (Data inspector). Every emergency-series value records its source cell; its indices and forecasts are computed by the pipeline.
          </li>
          <li>
            <strong>Privacy.</strong> Only published aggregate statistics are used; no patient-level records, no personal data, no uploads.
          </li>
          <li>
            <strong>Misleading conclusions prevented.</strong> Measures are never interchanged; missing values are never zero; rates are labelled unadjusted; gaps are reported, not corrected.
          </li>
        </ul>
        <h3 className="wl-method__sub">Indicators this build does not provide</h3>
        <ul className="wl-bullets">
          {unavailable.map(([name, why]) => (
            <li key={name}>
              <strong>{name}:</strong> {why}.
            </li>
          ))}
        </ul>
        <h3 className="wl-method__sub">Known limitations</h3>
        <ul className="wl-bullets">
          {manifest.limitations.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
