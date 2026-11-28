import { useId, type ReactNode } from 'react';
import { useDataMode } from '../app/data-mode-context';
import { StatusChip } from '../components/StatusChip';
import { MODES } from '../data/dataMode';
import { buildCsv, downloadText, type CsvCell } from '../lib/csv';

export interface TableSpec {
  caption: string;
  columns: readonly string[];
  rows: readonly (readonly (string | number | null)[])[];
  /** Optional formatter so the table shows exactly what the chart shows (numbers, em dash for missing). */
  render?: (value: string | number | null, column: number) => string;
}

export interface ExportSpec {
  filename: string;
  header: readonly string[];
  rows: readonly (readonly CsvCell[])[];
  /** Scope lines written at the top of the file. Mode and release are added automatically. */
  meta: readonly (readonly [string, string])[];
}

export interface Explainer {
  /** What data, exactly: measure, period, selected filters. */
  data: string;
  /** What each visual channel (position, length, colour, dash) means. */
  encoding: string;
  conclude: readonly string[];
  cannot: readonly string[];
  limits: readonly string[];
}

export interface ChartCardProps {
  figure: string; // "FIG 01"
  title: string;
  question: string;
  tone?: 'light' | 'dark';
  controls?: ReactNode;
  source: string;
  explainer: Explainer;
  table: TableSpec;
  exportSpec: ExportSpec;
  children: ReactNode;
}

/**
 * The frame every figure shares (Part V): the research question, the chart, controls, provenance, a "how to read this"
 * panel (data / encoding / what you can and cannot conclude / limits), a table alternative that shows the same values, and
 * a CSV export that carries its scope, mode and source. Nothing is decorative.
 */
export function ChartCard({ figure, title, question, tone = 'light', controls, source, explainer, table, exportSpec, children }: ChartCardProps) {
  const id = useId();
  const mode = useDataMode();
  const fmt = table.render ?? ((v: string | number | null) => (v === null ? '—' : String(v)));
  return (
    <figure className="wl-card" data-tone={tone} aria-labelledby={`${id}-t`}>
      <header className="wl-card__head">
        <p className="wl-card__fig">{figure}</p>
        <h3 id={`${id}-t`}>{title}</h3>
        <p className="wl-card__q">{question}</p>
      </header>
      {controls && <div className="wl-card__tools">{controls}</div>}
      <div className="wl-chart" data-tone={tone}>
        {children}
      </div>
      <figcaption className="wl-card__meta">
        <span>{source}</span>
        <StatusChip mode={mode} announce={false} />
        <button
          type="button"
          className="wl-btn wl-btn--ghost"
          onClick={() => {
            downloadText(
              exportSpec.filename,
              buildCsv([...exportSpec.meta, ['dataset mode', MODES[mode].label], ['note', 'Aggregate hospital activity; episodes are not unique patients. Missing values are empty, never zero.']], exportSpec.header, exportSpec.rows),
            );
          }}
        >
          Export CSV
        </button>
      </figcaption>
      <details className="wl-read">
        <summary>How to read this chart</summary>
        <dl>
          <dt>Data</dt>
          <dd>{explainer.data}</dd>
          <dt>Encoding</dt>
          <dd>{explainer.encoding}</dd>
          <dt>You can conclude</dt>
          <dd>
            <ul>
              {explainer.conclude.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </dd>
          <dt>You cannot conclude</dt>
          <dd>
            <ul>
              {explainer.cannot.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </dd>
          <dt>Limitations</dt>
          <dd>
            <ul>
              {explainer.limits.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </dd>
        </dl>
      </details>
      <details className="wl-read">
        <summary>View as table</summary>
        <div className="wl-tablewrap" tabIndex={0} role="region" aria-label={`${title}: data table`}>
          <table className="wl-table">
            <caption>{table.caption}</caption>
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) =>
                    c === 0 ? (
                      <th key={c} scope="row">
                        {fmt(cell, c)}
                      </th>
                    ) : (
                      <td key={c} className="num">
                        {fmt(cell, c)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
