import { useMemo, useState } from 'react';
import { ChartCard } from '../../charts/ChartCard';
import { LineChart } from '../../charts/LineChart';
import { METHOD_KEYS, METHOD_LABEL, StackedBars, type MethodKey } from '../../charts/StackedBars';
import { DataGate } from '../../components/DataGate';
import type { Dataset } from '../../data/dataset';
import { fmtInt, fyStamp, monthYear, MISSING } from '../../lib/format';
import { annualSeries, methodMonthly } from '../models';

const SWATCH: Record<MethodKey, string> = { elective: 's1', emergency: 'hi', other: 'hatch' };

export function PathwaysPage() {
  return <DataGate>{(dataset) => <PathwaysBody ds={dataset} />}</DataGate>;
}

function PathwaysBody({ ds }: { ds: Dataset }) {
  const fy = ds.fiscalYear;
  const stamp = fyStamp(fy);
  const months = useMemo(() => methodMonthly(ds), [ds]);
  const elective = useMemo(() => annualSeries(ds, { table: 'ST1', measure: 'FAE', dimension: 'admission_method', categories: { admission_method: 'elective' } }), [ds]);
  const emergency = useMemo(() => annualSeries(ds, { table: 'ST1', measure: 'FAE', dimension: 'admission_method', categories: { admission_method: 'emergency' } }), [ds]);
  const residual = useMemo(() => ds.findDerived({ kind: 'residual_other', measure: 'FAE' }), [ds]);
  const [visible, setVisible] = useState<Record<MethodKey, boolean>>({ elective: true, emergency: true, other: true });

  const source = `NHS England, Hospital Admitted Patient Care Activity ${stamp}`;
  const scope = [['measure', 'FAE (finished admission episodes) by admission method, England'], ['source', source]] as const;
  const other = elective.map((p) => ({ x: p.period, y: residual.find((d) => d.period === p.period)?.value ?? null, id: residual.find((d) => d.period === p.period)?.id ?? `${p.id}:residual` }));
  const annualRows = elective.map((p, i) => [p.period, p.value, emergency[i]?.value ?? null, other[i]?.y ?? null] as const);

  return (
    <>
      <section className="wl-note wl-note--lead" aria-labelledby="pw-scope">
        <h2 id="pw-scope" className="wl-section-title">
          Read this first
        </h2>
        <p>
          Elective and emergency admissions <strong>do not add up to all admissions</strong>. The remainder is shown as its own part and labelled as such; the monthly table publishes it as &ldquo;Other&rdquo;, while the annual table does not, so the annual remainder is computed as the published total minus elective and emergency. What &ldquo;Other&rdquo; contains is not defined in the workbook. This page shows how admissions began, not how patients moved between services, so there is no flow diagram: the data holds no such links.
        </p>
      </section>

      <section className="wl-section" aria-labelledby="pw-month">
        <h2 id="pw-month" className="wl-section-title">
          Month by month
        </h2>
        <ChartCard
          figure="FIG 10"
          title="Admission method by month"
          question="How is each month's published FAE total divided between elective, emergency and other admissions?"
          source={`${source} · Summary table 3 · FY ${fy}`}
          controls={
            <fieldset className="wl-seg">
              <legend className="wl-seg__legend">Show</legend>
              <div className="wl-seg__row">
                {METHOD_KEYS.map((k) => (
                  <label key={k} className="wl-seg__opt">
                    <input
                      type="checkbox"
                      checked={visible[k]}
                      onChange={(e) => {
                        setVisible((v) => ({ ...v, [k]: e.target.checked }));
                      }}
                    />
                    <span>{METHOD_LABEL[k]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          }
          explainer={{
            data: `FAE per month in ${fy} split by the published admission-method columns. Each stack's full height is the published monthly total.`,
            encoding: `Stacked bars from zero. ${METHOD_KEYS.map((k) => `${METHOD_LABEL[k]}: ${SWATCH[k] === 'hatch' ? 'hatched' : SWATCH[k] === 'hi' ? 'orange' : 'dark'}`).join('; ')}. Parts are separated by a thin gap. Hiding a part re-scales the stack; it does not change any value.`,
            conclude: ['How the mix of admission methods moves through the fiscal year.', 'Which part drives the monthly total.'],
            cannot: ['What the Other part consists of.', 'Whether the mix recurs in other years: one year is observed.'],
            limits: ['Method categories come from the published table; their code-level definitions are unconfirmed (open question Q2).'],
          }}
          table={{
            caption: `FAE by admission method and month, ${fy}`,
            columns: ['Month', 'Elective', 'Emergency', 'Other', 'Published total'],
            rows: months.map((m) => [monthYear(m.month), m.elective, m.emergency, m.other, m.total]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: `wardline-fae-method-monthly-${fy}.csv`,
            header: ['month', 'elective', 'emergency', 'other', 'published_total'],
            rows: months.map((m) => [m.month, m.elective, m.emergency, m.other, m.total]),
            meta: [...scope, ['period', `Fiscal year ${fy}`], ['table', 'Summary table 3']],
          }}
        >
          <ul className="wl-legend" aria-label="Admission methods">
            {METHOD_KEYS.map((k) => (
              <li key={k}>
                <span className={`wl-swatch wl-swatch--${SWATCH[k]}`} aria-hidden="true" />
                {METHOD_LABEL[k]}
              </li>
            ))}
          </ul>
          <StackedBars data={months} visible={visible} />
        </ChartCard>
      </section>

      <section className="wl-section" aria-labelledby="pw-annual">
        <h2 id="pw-annual" className="wl-section-title">
          Ten fiscal years
        </h2>
        <ChartCard
          figure="FIG 11"
          title="Admission method by fiscal year"
          question="How have elective, emergency and remaining admissions changed since 2016-17?"
          source={`${source} · Summary table 1`}
          explainer={{
            data: 'Annual FAE for elective and emergency admissions as published, and the remainder of the published total (computed by Wardline).',
            encoding: 'Position on a zero-based axis; each point is one fiscal year. The remainder is dashed to show it is computed, not published.',
            conclude: ['The direction and size of change in each part, including the 2020-21 fall.'],
            cannot: ['What caused any change.', 'Seasonality within a year.'],
            limits: ['Each year is a separate annual release; revisions between releases are not checked.'],
          }}
          table={{
            caption: 'Annual FAE by admission method, England',
            columns: ['Fiscal year', 'Elective', 'Emergency', 'Remainder (computed)'],
            rows: annualRows.map((r) => [...r]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: 'wardline-fae-method-annual.csv',
            header: ['fiscal_year', 'elective', 'emergency', 'remainder_computed'],
            rows: annualRows.map((r) => [...r]),
            meta: [...scope, ['table', 'Summary table 1; remainder = published FAE total - elective - emergency']],
          }}
        >
          <LineChart
            title="Annual finished admission episodes by admission method, England"
            yTitle="Episodes per year"
            zeroBaseline
            xLabel={(x) => fyStamp(x)}
            format={fmtInt}
            series={[
              { id: 'emergency', label: 'Emergency', role: 'hi', points: emergency.map((p) => ({ x: p.period, y: p.value, id: p.id })) },
              { id: 'elective', label: 'Elective', role: 's1', points: elective.map((p) => ({ x: p.period, y: p.value, id: p.id })) },
              { id: 'other', label: 'Remainder (computed)', role: 's2', dashed: true, points: other },
            ]}
          />
        </ChartCard>
      </section>
    </>
  );
}
