import type { MonthDatum } from '../features/models';
import { fmtDecimal, fmtInt, monthLong, monthShort } from '../lib/format';
import type { RhythmMode } from './MonthlyRhythmChart';
import { metricOf } from './MonthlyRhythmChart';

export interface HeatRow {
  label: string; // "FY 2025-26"
  months: readonly MonthDatum[]; // one fiscal year, April..March
}

const FY_ORDER = ['04', '05', '06', '07', '08', '09', '10', '11', '12', '01', '02', '03'];

/**
 * Year-by-month matrix. Columns are the twelve months of a fiscal year in April..March order; each row is one fiscal year,
 * so the calendar-year change at January is explicit. Colour runs from the LOWEST to the HIGHEST observed value in the
 * selected measure (a relative scale, stated in the legend); the number is printed under every cell, so colour never carries
 * the value alone. A missing month is a hatched cell with an em dash, never a pale one.
 */
export function HeatStrip({ rows, mode, selected, onSelect }: { rows: readonly HeatRow[]; mode: RhythmMode; selected: string | null; onSelect: (month: string | null) => void }) {
  const all = rows.flatMap((r) => r.months.map((m) => metricOf(m, mode))).filter((v): v is number => v !== null);
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  // Two decimals in millions: one decimal made every month read 1.5M or 1.6M, hiding the differences the cells encode.
  const fmt = (v: number): string => (mode === 'count' ? `${fmtDecimal(v / 1e6, 2)}M` : fmtInt(v));
  return (
    <div className="wl-heat">
      {rows.map((row) => (
        <div key={row.label} className="wl-heat__row">
          <span className="wl-heat__year">{row.label}</span>
          <div className="wl-heat__cells">
            {FY_ORDER.map((mm) => {
              const m = row.months.find((x) => x.month.endsWith(`-${mm}`));
              if (!m) return <span key={mm} className="wl-heat__cell wl-heat__cell--none" aria-hidden="true" />;
              const v = metricOf(m, mode);
              const t = v === null || hi === lo ? 0 : (v - lo) / (hi - lo);
              const isSel = selected === m.month;
              return (
                <button
                  key={m.month}
                  type="button"
                  className="wl-heat__cell"
                  aria-pressed={isSel}
                  onClick={() => {
                    onSelect(isSel ? null : m.month);
                  }}
                >
                  <span className="wl-heat__mon">{monthShort(m.month)}</span>
                  <span className="wl-heat__block" data-missing={v === null ? 'true' : undefined} style={v === null ? undefined : { background: `color-mix(in srgb, var(--hi) ${Math.round(10 + t * 70)}%, var(--surface))` }} />
                  <span className="wl-heat__val num">{v === null ? '—' : fmt(v)}</span>
                  {/* The accessible name is the visible text plus this detail, so it always contains what sighted users read (WCAG 2.5.3). */}
                  <span className="sr-only">{v === null ? `, ${monthLong(m.month)}: not observed` : `, ${monthLong(m.month)}: ${fmtInt(v)} admissions${mode === 'per_day' ? ' per day' : ''}`}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div className="wl-heat__legend" aria-hidden="true">
        <span className="num">{`lowest observed ${fmt(lo)}`}</span>
        <span className="wl-heat__ramp" />
        <span className="num">{`highest observed ${fmt(hi)}`}</span>
      </div>
    </div>
  );
}
