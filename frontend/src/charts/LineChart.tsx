import { scaleLinear, scalePoint } from 'd3-scale';
import { line as d3line } from 'd3-shape';
import { useId } from 'react';
import { fmtCompact } from '../lib/format';
import { useContainerWidth, useRoving, useTip } from './hooks';
import { Tooltip } from './Tooltip';

export interface LinePoint {
  x: string;
  y: number | null;
  id: string;
}
export interface LineSeries {
  id: string;
  label: string;
  points: readonly LinePoint[];
  /** Series 1 = solid primary, 2 = dashed comparison, 3 = highlight. Never colour alone: dash + direct label too. */
  role: 's1' | 's2' | 'hi';
  dashed?: boolean;
}
export interface LineMarker {
  seriesId: string;
  x: string;
  label: string;
}

interface Props {
  series: readonly LineSeries[];
  xLabel: (x: string) => string;
  format: (n: number) => string;
  axisFormat?: (n: number) => string;
  yTitle: string;
  title: string;
  markers?: readonly LineMarker[];
  /** Reference line (e.g. index 100). */
  reference?: { y: number; label: string };
  /** true = axis starts at zero (counts); false = fit the data (indexed series). */
  zeroBaseline: boolean;
  /** Shaded, labelled spans of x (inclusive), e.g. a declared disruption. */
  bands?: readonly { from: string; to: string; label: string }[];
  /** Dots on every point (default). Long series turn them off; the hover and keyboard targets stay. */
  dots?: boolean;
}

const MARGIN = { top: 38, right: 18, bottom: 40, left: 52 };

/** Multi-series line chart over ordered categories (fiscal years). Gaps break the line; nothing is interpolated. */
export function LineChart({ series, xLabel, format, axisFormat = fmtCompact, yTitle, title, markers = [], reference, zeroBaseline, bands = [], dots = true }: Props) {
  const [ref, width] = useContainerWidth();
  const { tip, show, hide } = useTip<{ x: string; rows: { label: string; value: number | null; role: string }[] }>();
  const titleId = useId();
  const xs = series[0]?.points.map((p) => p.x) ?? [];
  const roving = useRoving(xs.length);

  const height = Math.round(Math.min(360, Math.max(260, width * 0.46)));
  const plotW = width - MARGIN.left - MARGIN.right - 36; // room for end labels
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const all = series.flatMap((s) => s.points.map((p) => p.y).filter((v): v is number => v !== null));
  const lo = zeroBaseline ? 0 : Math.min(...all, reference?.y ?? Infinity);
  const hi = Math.max(...all, reference?.y ?? -Infinity);
  const y = scaleLinear().domain([lo, hi]).nice(4).range([plotH, 0]);
  const x = scalePoint().domain(xs).range([0, plotW]).padding(0.15);
  // Label every n-th year, counted back from the latest so the newest year is always labelled and labels never touch (~56px each).
  const labelStep = Math.max(1, Math.ceil(56 / (plotW / Math.max(1, xs.length - 1))));
  const gen = d3line<LinePoint>().defined((p) => p.y !== null).x((p) => x(p.x) ?? 0).y((p) => y(p.y ?? 0));

  return (
    <div ref={ref} className="wl-chart__frame">
      <ul className="wl-legend" aria-label="Series">
        {series.map((s) => (
          <li key={s.id}>
            <svg width="28" height="10" aria-hidden="true">
              <line x1="0" x2="28" y1="5" y2="5" className={`wl-line wl-line--${s.role}`} strokeDasharray={s.dashed ? '5 4' : undefined} />
            </svg>
            {s.label}
          </li>
        ))}
      </ul>
      <svg width={width} height={height} role="group" aria-labelledby={titleId} className="wl-svg">
        <title id={titleId}>{title}</title>
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          <text className="wl-axis-title" x={-MARGIN.left + 4} y={-20}>
            {yTitle}
          </text>
          {y.ticks(4).map((t) => (
            <g key={t}>
              <line className="wl-grid" x1={0} x2={plotW} y1={y(t)} y2={y(t)} data-zero={t === 0 && zeroBaseline ? 'true' : undefined} />
              <text className="wl-axis" x={-8} y={y(t)} dy="0.32em" textAnchor="end">
                {axisFormat(t)}
              </text>
            </g>
          ))}
          {bands.map((b) => {
            const x0 = x(b.from);
            const x1 = x(b.to);
            if (x0 === undefined || x1 === undefined) return null;
            return (
              <g key={b.label}>
                <rect className="wl-band" x={x0} y={0} width={Math.max(2, x1 - x0)} height={plotH} />
                <text className="wl-axis" x={(x0 + x1) / 2} y={12} textAnchor="middle">
                  {b.label}
                </text>
              </g>
            );
          })}
          {reference && (
            <g>
              <line className="wl-mean" x1={0} x2={plotW} y1={y(reference.y)} y2={y(reference.y)} />
              <text className="wl-axis wl-axis--strong" x={4} y={y(reference.y) - 6}>
                {reference.label}
              </text>
            </g>
          )}
          {series.map((s) => (
            <g key={s.id}>
              <path className={`wl-line wl-line--${s.role}`} d={gen(s.points as LinePoint[]) ?? ''} strokeDasharray={s.dashed ? '6 5' : undefined} pathLength={s.dashed ? undefined : 1} data-draw={s.dashed ? undefined : 'true'} fill="none" />
              {dots && s.points.map(
                (p) =>
                  p.y !== null && (
                    <circle key={p.x} className={`wl-dot wl-dot--${s.role}`} cx={x(p.x) ?? 0} cy={y(p.y)} r={4} />
                  ),
              )}
              {(() => {
                const last = [...s.points].reverse().find((p) => p.y !== null);
                return last && last.y !== null ? (
                  <text className={`wl-endlabel wl-endlabel--${s.role}`} x={(x(last.x) ?? 0) + 10} y={y(last.y)} dy="0.32em">
                    {s.label.split(' ')[0]}
                  </text>
                ) : null;
              })()}
            </g>
          ))}
          {markers.map((m) => {
            const s = series.find((q) => q.id === m.seriesId);
            const p = s?.points.find((q) => q.x === m.x);
            const py = p?.y ?? null;
            if (py === null) return null;
            const cx = x(m.x) ?? 0;
            return (
              <g key={`${m.seriesId}-${m.x}`}>
                <circle className="wl-ring" cx={cx} cy={y(py)} r={8} />
                <text className="wl-flag" x={Math.min(Math.max(cx, 40), plotW - 40)} y={y(py) + 26} textAnchor="middle">
                  {m.label}
                </text>
              </g>
            );
          })}
          {xs.map((k, i) => {
            const cx = x(k) ?? 0;
            const rows = series.map((s) => ({ label: s.label, value: s.points[i]?.y ?? null, role: s.role }));
            const name = `${xLabel(k)}: ${rows.map((r) => `${r.label} ${r.value === null ? 'not observed' : format(r.value)}`).join('; ')}`;
            const anchorY = Math.min(...rows.map((r) => (r.value === null ? plotH : y(r.value))));
            return (
              <g key={k}>
                <rect
                  ref={roving.register(i)}
                  className="wl-hit"
                  x={cx - plotW / xs.length / 2}
                  y={-4}
                  width={plotW / xs.length}
                  height={plotH + 8}
                  role="img"
                  aria-label={name}
                  tabIndex={roving.active === i ? 0 : -1}
                  onPointerEnter={() => {
                    show(MARGIN.left + cx, MARGIN.top + anchorY - 8, { x: k, rows });
                  }}
                  onPointerLeave={hide}
                  onFocus={() => {
                    roving.setActive(i);
                    show(MARGIN.left + cx, MARGIN.top + anchorY - 8, { x: k, rows });
                  }}
                  onBlur={hide}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') hide();
                    else roving.onKeyDown(e, i);
                  }}
                />
                {(xs.length - 1 - i) % labelStep === 0 && (
                  <text className="wl-axis" x={cx} y={plotH + 22} textAnchor="middle">
                    {xLabel(k)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {tip && (
        <Tooltip x={tip.x} y={tip.y} width={width}>
          <strong>{xLabel(tip.data.x)}</strong>
          {tip.data.rows.map((r) => (
            <span key={r.label}>{`${r.label}: ${r.value === null ? 'not observed' : format(r.value)}`}</span>
          ))}
        </Tooltip>
      )}
    </div>
  );
}
