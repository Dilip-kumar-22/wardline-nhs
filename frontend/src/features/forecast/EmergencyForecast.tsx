import { useMemo, useState } from 'react';
import { ChartCard } from '../../charts/ChartCard';
import { LineChart } from '../../charts/LineChart';
import { SegmentedControl } from '../../components/SegmentedControl';
import type { SeriesBundle } from '../../data/series';
import { fmtDecimal, fmtInt, monthYear, MISSING } from '../../lib/format';
import { sourceLine } from '../emergency/model';
import { forecastSummary, holdoutPath, splitMonths } from './model';

const HORIZON_OPTIONS = [
  { value: '1', label: '1 month ahead' },
  { value: '2', label: '2 months' },
  { value: '3', label: '3 months' },
] as const;

/** The evaluation of docs/12-FORECAST-PROTOCOL.md on the second series, exactly as the pipeline computed it. */
export function EmergencyForecast({ bundle }: { bundle: SeriesBundle }) {
  const f = bundle.forecast;
  const summary = useMemo(() => forecastSummary(f), [f]);
  const [horizon, setHorizon] = useState<'1' | '2' | '3'>('1');
  const path = useMemo(() => holdoutPath(f, Number(horizon)), [f, horizon]);
  const split = useMemo(() => splitMonths(bundle), [bundle]);
  const source = sourceLine(bundle);
  const name = (id: string): string => f.candidates.find((c) => c.id === id)?.name ?? id;
  const scope = [
    ['measure', 'Total emergency admissions (monthly A&E collection; not HES), England'],
    ['source', source],
    ['protocol', `${f.protocol} (sha256 ${f.protocol_sha256})`],
  ] as const;
  const mae = Math.max(...f.candidates.flatMap((c) => [f.scores[c.id]?.development.pooled.mae ?? 0, f.scores[c.id]?.holdout.pooled.mae ?? 0]));

  const baseline = new Map(bundle.forecast.forward.baseline_values.map((b) => [b.target, b.forecast]));
  return (
    <>
      <section className="wl-callout wl-callout--verdict" aria-labelledby="fc-verdict">
        <h2 id="fc-verdict" className="wl-section-title">
          What the test showed
        </h2>
        <p>
          <strong>{`${name(f.selected)} was chosen on the development months, but on the final ${summary.holdoutMonths} months it did ${summary.selectedBeatsSeasonalNaive ? '' : 'not '}beat the seasonal naive baseline.`}</strong>{' '}
          {`Average error: ${fmtInt(summary.selectedMae)} admissions a month for the chosen model, ${fmtInt(summary.seasonalNaiveMae)} for seasonal naive (${fmtDecimal(summary.selectedWape, 2)}% against ${fmtDecimal(summary.seasonalNaiveWape, 2)}% of volume).`}
        </p>
        <p>
          {`The empirical 80% range built from development errors contained ${f.error_range.holdout_covered} of ${f.error_range.holdout_n} holdout values, fewer than its construction suggests, so it is not a calibrated interval.`}
        </p>
      </section>

      <section className="wl-section" aria-labelledby="fc-split">
        <h2 id="fc-split" className="wl-section-title">
          Which months did what
        </h2>
        <p className="wl-lede-note">
          Models only ever see months before the one they forecast. The choice between them used the development months; the holdout was read once, afterwards.
        </p>
        <figure className="wl-split" aria-label="How the months were used">
          <ol>
            {split.map((s) => (
              <li key={s.id} data-part={s.id} style={{ flexGrow: s.months }}>
                <strong>{s.label}</strong>
                <span>{`${monthYear(s.from)} to ${monthYear(s.to)}`}</span>
                <span className="num">{`${s.months} months`}</span>
              </li>
            ))}
          </ol>
          <figcaption>
            {`Development: ${f.development.n_origins} rolling origins. Holdout: ${f.holdout.n_origins} origins. Horizons 1 to 3 months.`}
          </figcaption>
        </figure>
      </section>

      <section className="wl-section" aria-labelledby="fc-models">
        <h2 id="fc-models" className="wl-section-title">
          Every model, development and holdout
        </h2>
        <ChartCard
          figure="FIG 16"
          title="Average error by model"
          question="Which model had the smallest average error, and did the choice made on development hold up?"
          source={source}
          explainer={{
            data: 'Mean absolute error in admissions per month, averaged over 1, 2 and 3 months ahead.',
            encoding: 'Two bars per model: development (outline) and final holdout (solid). Shorter is better.',
            conclude: ['Which models did better than the two naive baselines on these months.'],
            cannot: ['That the ranking will hold on future months. The holdout is 12 months of one series.'],
            limits: ['All candidates are shown, including those that lose to the baselines.', 'MASE divides by an in-sample error that includes the COVID disruption, so it flatters every model.'],
          }}
          table={{
            caption: 'Errors by model (admissions per month)',
            columns: ['Model', 'Dev MAE', 'Holdout MAE', 'Holdout RMSE', 'Holdout WAPE %', 'Holdout MASE'],
            rows: f.candidates.map((c) => {
              const s = f.scores[c.id];
              return [`${c.id} ${c.name}${c.id === f.selected ? ' (selected)' : ''}`, s?.development.pooled.mae ?? null, s?.holdout.pooled.mae ?? null, s?.holdout.pooled.rmse ?? null, s?.holdout.pooled.wape_pct ?? null, s?.holdout.pooled.mase ?? null];
            }),
            render: (v, column) => (v === null ? MISSING : typeof v === 'string' ? v : column >= 4 ? fmtDecimal(v, column === 4 ? 2 : 3) : fmtInt(v)),
          }}
          exportSpec={{
            filename: 'wardline-emergency-forecast-scores.csv',
            header: ['model', 'split', 'horizon', 'mae', 'rmse', 'wape_pct', 'mase'],
            rows: f.candidates.flatMap((c) =>
              (['development', 'holdout'] as const).flatMap((sp) =>
                (['1', '2', '3'] as const).map((h) => {
                  const m = f.scores[c.id]?.[sp].by_horizon[h];
                  return [c.id, sp, h, m?.mae ?? null, m?.rmse ?? null, m?.wape_pct ?? null, m?.mase ?? null];
                }),
              ),
            ),
            meta: [...scope],
          }}
        >
          <ol className="wl-compare" aria-label="Mean absolute error by model">
            {f.candidates.map((c) => {
              const dev = f.scores[c.id]?.development.pooled.mae ?? 0;
              const hold = f.scores[c.id]?.holdout.pooled.mae ?? 0;
  return (
                <li key={c.id} data-selected={c.id === f.selected ? 'true' : undefined}>
                  <span className="wl-compare__name">
                    {c.name}
                    {c.id === f.selected && <em> selected</em>}
                    {(c.id === 'M0' || c.id === 'M1') && <em> baseline</em>}
                  </span>
                  <span className="wl-compare__row">
                    <span className="wl-compare__track" aria-hidden="true">
                      <span className="wl-compare__bar" data-split="development" style={{ width: `${(dev / mae) * 100}%` }} />
                    </span>
                    <span className="num">{`${fmtInt(dev)} dev`}</span>
                  </span>
                  <span className="wl-compare__row">
                    <span className="wl-compare__track" aria-hidden="true">
                      <span className="wl-compare__bar" data-split="holdout" style={{ width: `${(hold / mae) * 100}%` }} />
                    </span>
                    <span className="num">{`${fmtInt(hold)} holdout`}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </ChartCard>
        <dl className="wl-defs">
          {f.candidates.map((c) => (
            <div key={c.id}>
              <dt>{`${c.id} ${c.name}`}</dt>
              <dd>{c.description}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="wl-section" aria-labelledby="fc-holdout">
        <h2 id="fc-holdout" className="wl-section-title">
          Month by month on the holdout
        </h2>
        <ChartCard
          figure="FIG 17"
          title="What was forecast, and what happened"
          question="Where did the chosen model and the seasonal naive miss on the final months?"
          source={source}
          controls={<SegmentedControl legend="Horizon" options={HORIZON_OPTIONS} value={horizon} onChange={setHorizon} />}
          explainer={{
            data: `Holdout targets for forecasts made ${horizon} ${horizon === '1' ? 'month' : 'months'} ahead.`,
            encoding: 'Solid: observed. Highlight: the selected model. Dashed: seasonal naive.',
            conclude: ['Which months each model missed, and by how much (table).'],
            cannot: ['Anything beyond these 10 origins.'],
            limits: ['Retrospective: values as revised, not as first published.'],
          }}
          table={{
            caption: `Holdout, ${horizon} ${horizon === '1' ? 'month' : 'months'} ahead`,
            columns: ['Month', 'Observed', name(f.selected), 'Seasonal naive', 'Error of selected'],
            rows: path.map((p) => [monthYear(p.target), p.actual, p.selected, p.seasonalNaive, p.actual - p.selected]),
            render: (v) => (v === null ? MISSING : typeof v === 'string' ? v : fmtInt(v)),
          }}
          exportSpec={{
            filename: `wardline-emergency-holdout-h${horizon}.csv`,
            header: ['target', 'observed', `forecast_${f.selected}`, 'forecast_M1'],
            rows: path.map((p) => [p.target, p.actual, p.selected, p.seasonalNaive]),
            meta: [...scope, ['horizon_months', horizon]],
          }}
        >
          <LineChart
            series={[
              { id: 'obs', label: 'Observed', role: 's1', points: path.map((p) => ({ x: p.target, y: p.actual, id: `a${p.target}` })) },
              { id: 'sel', label: name(f.selected), role: 'hi', points: path.map((p) => ({ x: p.target, y: p.selected, id: `s${p.target}` })) },
              ...(f.selected === 'M1' ? [] : [{ id: 'sn', label: 'Seasonal naive', role: 's2' as const, dashed: true, points: path.map((p) => ({ x: p.target, y: p.seasonalNaive, id: `n${p.target}` })) }]),
            ]}
            xLabel={(p) => monthYear(p)}
            format={fmtInt}
            yTitle="Admissions per month"
            title="Holdout forecasts against observed emergency admissions"
            zeroBaseline={false}
          />
        </ChartCard>
      </section>

      <section className="wl-section" aria-labelledby="fc-forward">
        <h2 id="fc-forward" className="wl-section-title">
          The next three months: baseline and chosen model
        </h2>
        <p className="wl-lede-note">
          {`Refitted on all months to ${monthYear(f.forward.origin)}. These are model extrapolations from this file, not NHS forecasts and not operational advice. ${f.forward.preferred === 'M1' ? 'The chosen model did not beat seasonal naive on the holdout, so seasonal naive is the preferred value. ' : ''}The range belongs to the chosen model: its empirical development error range (${f.error_range.holdout_covered} of ${f.error_range.holdout_n} coverage on the holdout).`}
        </p>
        <div className="wl-tablewrap wl-tablewrap--narrow" tabIndex={0} role="region" aria-label="Forward values table">
          <table className="wl-table">
            <caption>{`Extrapolations: seasonal naive and ${name(f.forward.model)}`}</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                <th scope="col">Months ahead</th>
                <th scope="col">{f.forward.preferred === 'M1' ? 'Seasonal naive (preferred)' : 'Seasonal naive'}</th>
                <th scope="col">{name(f.forward.model)}</th>
                <th scope="col">Its empirical range</th>
              </tr>
            </thead>
            <tbody>
              {f.forward.values.map((v) => (
                <tr key={v.target}>
                  <th scope="row">{monthYear(v.target)}</th>
                  <td className="num">{v.horizon}</td>
                  <td className="num">{baseline.has(v.target) ? fmtInt(baseline.get(v.target) ?? 0) : MISSING}</td>
                  <td className="num">{fmtInt(v.forecast)}</td>
                  <td className="num">{`${fmtInt(v.range_low)} to ${fmtInt(v.range_high)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
