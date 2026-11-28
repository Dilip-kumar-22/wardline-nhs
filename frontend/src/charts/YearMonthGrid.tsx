import { FY_MONTHS, monthAbbrev, type GridRow } from '../features/emergency/model';
import { fmtDecimal, fmtInt, monthLong, MISSING } from '../lib/format';

/** Deviation (in percent) at which the tint reaches full strength. */
const FULL = 7;

function signed(index: number): string {
  const pct = (index - 1) * 100;
  const body = fmtDecimal(Math.abs(pct), 1);
  return `${pct <= -0.05 ? '−' : pct >= 0.05 ? '+' : ''}${body}`;
}

/**
 * Fiscal year x month grid of the seasonal index. A diverging tint (above the month's moving-average trend in the highlight
 * hue, below in the primary series hue, neutral at zero) with the signed percentage printed in every cell, so colour never carries
 * the value alone. It is a real table: headers name the year and month for assistive technology.
 */
export function YearMonthGrid({ rows, caption }: { rows: readonly GridRow[]; caption: string }) {
  return (
    <div className="wl-grid-table" tabIndex={0} role="region" aria-label={caption}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Fiscal year</th>
            {FY_MONTHS.map((m) => (
              <th key={m} scope="col">
                {monthAbbrev(m)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.fiscalYear} data-disrupted={row.affected ? 'true' : undefined}>
              <th scope="row">
                {row.fiscalYear}
                {!row.comparable && <span className="wl-grid-table__flag"> part</span>}
                {row.affected && <span className="wl-grid-table__flag">{row.disrupted ? ' COVID' : ' near COVID'}</span>}
              </th>
              {row.cells.map((cell, i) => {
                const month = FY_MONTHS[i] ?? 0;
                if (!cell) return <td key={month} className="wl-grid-table__none">{MISSING}</td>;
                if (cell.index === null) {
                  return (
                    <td key={month} className="wl-grid-table__partial" title={`${monthLong(cell.period)}: ${fmtInt(cell.perDay)} a day (no trend value at the ends of the series)`}>
                      <span aria-hidden="true">·</span>
                      <span className="sr-only">{`${fmtInt(cell.perDay)} a day, no trend value`}</span>
                    </td>
                  );
                }
                const strength = Math.min(1, (Math.abs(cell.index - 1) * 100) / FULL);
                const hue = cell.index >= 1 ? 'var(--hi)' : 'var(--s1)';
                return (
                  <td
                    key={month}
                    style={{ background: `color-mix(in srgb, ${hue} ${Math.round(strength * 34)}%, transparent)` }}
                    title={`${monthLong(cell.period)}: ${signed(cell.index)}% against the trend (${fmtInt(cell.count)} admissions, ${fmtInt(cell.perDay)} a day)${cell.affected ? '; trend affected by the disruption' : ''}`}
                  >
                    {signed(cell.index)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="wl-grid-table__legend">
        <span className="wl-grid-table__key">
          <span className="wl-grid-table__swatch" data-side="below" aria-hidden="true" /> below the trend
        </span>
        <span className="wl-grid-table__key">
          <span className="wl-grid-table__swatch" data-side="above" aria-hidden="true" /> above it
        </span>
        <span>Percentage difference from a centred 12-month moving average; a dot means six months are not available on both sides.</span>
      </p>
    </div>
  );
}
