import { useMemo } from "react";
import { DataGate } from "../../components/DataGate";
import { Icon } from "../../components/Icon";
import { SeriesGate } from "../../components/SeriesGate";
import type { Dataset } from "../../data/dataset";
import { fyStamp, monthYear } from "../../lib/format";
import { forecastReadiness } from "../models";
import { EmergencyForecast } from "./EmergencyForecast";

/**
 * Forecast lab, two series, never mixed. Hospital episode admissions (HES): the readiness check reads the bundle and
 * fails, so no model is trained or drawn. Emergency admissions (A&E collection): the declared evaluation of docs/12-FORECAST-PROTOCOL.md,
 * computed by the pipeline and shown as it came out.
 */
export function ForecastPage() {
  return (
    <>
      <div className="wl-series-head">
        <h2 className="wl-series-head__title">Emergency admissions: evaluated</h2>
        <p>The monthly A&amp;E collection, reported months from June 2015. A different measure from the hospital episode series below.</p>
      </div>
      <SeriesGate>{(series) => <EmergencyForecast bundle={series} />}</SeriesGate>
      <div className="wl-series-head">
        <h2 className="wl-series-head__title">Hospital episodes (HES): not yet possible</h2>
        <p>Finished admission episodes, the measure used on the other pages.</p>
      </div>
      <DataGate>{(dataset) => <ForecastBody ds={dataset} />}</DataGate>
    </>
  );
}

function ForecastBody({ ds }: { ds: Dataset }) {
  const r = useMemo(() => forecastReadiness(ds), [ds]);
  const months = ds.months;
  const first = months[0];
  const last = months[months.length - 1];
  const rows = [
    {
      need: "Continuous, comparable monthly values of one measure",
      required: `${r.requiredMonths} months (3 full cycles)`,
      have: `${r.availableMonths} months${first && last ? `, ${monthYear(first)} to ${monthYear(last)}` : ""}`,
      met: r.availableMonths >= r.requiredMonths,
    },
    {
      need: "Complete annual cycles to learn a seasonal shape",
      required: "3 cycles",
      have: `${r.annualCycles} cycle (FY ${ds.fiscalYear})`,
      met: r.annualCycles >= 3,
    },
    {
      need: "Held-out months that no model choice ever sees",
      required: "A final test window after training and tuning windows",
      have: "No spare months: every month is needed to learn the shape",
      met: false,
    },
  ];
  return (
    <>
      <section className="wl-unavailable" aria-labelledby="fc-state">
        <div className="wl-unavailable__head">
          <Icon name="unavailable" size={22} />
          <h3 id="fc-state">
            {r.ready
              ? "Readiness check passed, but no HES forecasting model is part of this build."
              : "Forecast unavailable for hospital episodes: the readiness check has not passed."}
          </h3>
        </div>
        <p>
          A forecast is only meaningful with enough comparable history to train
          on and to test against. The check below compares what is required with
          what the loaded HES data (fiscal year {fyStamp(ds.fiscalYear)})
          provides. No HES forecast, interval or accuracy figure is shown, because
          none could be honestly evaluated.
        </p>
        <div
          className="wl-tablewrap"
          tabIndex={0}
          role="region"
          aria-label="Forecast readiness table"
        >
          <table>
            <caption className="sr-only">
              Forecast readiness: required evidence against evidence in the
              loaded bundle
            </caption>
            <thead>
              <tr>
                <th scope="col">Requirement</th>
                <th scope="col">Required</th>
                <th scope="col">In this bundle</th>
                <th scope="col">Met</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.need}>
                  <th scope="row">{row.need}</th>
                  <td>{row.required}</td>
                  <td>{row.have}</td>
                  <td>{row.met ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="wl-unavailable__next">
          <strong>What unlocks it:</strong> further monthly years of the same
          measure from NHS England, listed in the acquisition request (
          <code>MANUAL_DATA_ACQUISITION.md</code>). Annual totals cannot stand
          in for months.
        </p>
      </section>

      <section className="wl-section" aria-labelledby="fc-plan">
        <h3 id="fc-plan" className="wl-section-title">
          How HES would be evaluated when it is unlocked
        </h3>
        <p className="wl-lede-note">
          This is the design, not a result. Nothing below has been run.
        </p>
        <ol className="wl-steps">
          <li>
            <strong>Baselines first.</strong> Seasonal naive (same month last
            year) and a moving average. A model is only worth showing if it
            beats these on held-out months.
          </li>
          <li>
            <strong>Chronological split.</strong> Training, then a tuning
            window, then a final test window that is never used to choose a
            model. The model is chosen and locked before the test window is
            read.
          </li>
          <li>
            <strong>Rolling origin.</strong> Forecast 1 to 3 months ahead from
            several starting points, so one lucky month cannot decide the
            result.
          </li>
          <li>
            <strong>Plain error measures.</strong> Mean absolute error, root
            mean squared error and weighted absolute percentage error, reported
            with the baseline beside them.
          </li>
          <li>
            <strong>Honest uncertainty.</strong> Intervals only if they can be
            justified from the held-out errors; otherwise none.
          </li>
        </ol>
      </section>
    </>
  );
}
