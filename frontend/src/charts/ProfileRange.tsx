import { scaleLinear, scalePoint } from 'd3-scale';
import { useId } from 'react';
import { fmtDecimal } from '../lib/format';
import { useContainerWidth, useRoving, useTip } from './hooks';
import { Tooltip } from './Tooltip';

export interface ProfilePoint {
  key: string;
  label: string;
  mean: number;
  min: number;
  max: number;
  above: number;
  years: number;
}

const MARGIN = { top: 30, right: 12, bottom: 52, left: 48 };

const pct = (v: number): number => (v - 1) * 100;
const signed = (v: number): string => `${v < -0.05 ? '−' : v > 0.05 ? '+' : ''}${fmtDecimal(Math.abs(v), 1)}%`;

/**
 * For each month: the mean difference from the moving-average trend across years (dot), and the full range across years
 * (line). The count under each month says in how many of the years it ran above average: recurrence, shown as a count, not
 * claimed as a statistical test.
 */
export function ProfileRange({ points, title }: { points: readonly ProfilePoint[]; title: string }) {
  const [ref, width] = useContainerWidth();
  const { tip, show, hide } = useTip<ProfilePoint>();
  const roving = useRoving(points.length);
  const titleId = useId();
  const height = Math.round(Math.min(340, Math.max(260, width * 0.4)));
  const plotW = width - MARGIN.left - MARGIN.right;
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const lows = points.map((p) => pct(p.min));
  const highs = points.map((p) => pct(p.max));
  const bound = Math.ceil(Math.max(1, ...lows.map(Math.abs), ...highs.map(Math.abs)));
  const y = scaleLinear().domain([-bound, bound]).range([plotH, 0]);
  const x = scalePoint().domain(points.map((p) => p.key)).range([0, plotW]).padding(0.5);
  const showCounts = plotW / points.length >= 34;

  return (
    <div ref={ref} className="wl-chart__frame">
      <svg width={width} height={height} role="group" aria-labelledby={titleId} className="wl-svg">
        <title id={titleId}>{title}</title>
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          <text className="wl-axis-title" x={-MARGIN.left + 4} y={-14}>
            Difference from trend
          </text>
          {y.ticks(5).map((t) => (
            <g key={t}>
              <line className="wl-grid" x1={0} x2={plotW} y1={y(t)} y2={y(t)} data-zero={t === 0 ? 'true' : undefined} />
              <text className="wl-axis" x={-8} y={y(t)} dy="0.32em" textAnchor="end">
                {t > 0 ? `+${t}%` : t < 0 ? `−${Math.abs(t)}%` : '0'}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const cx = x(p.key) ?? 0;
            const name = `${p.label}: mean ${signed(pct(p.mean))}, range ${signed(pct(p.min))} to ${signed(pct(p.max))}, above average in ${p.above} of ${p.years} years`;
            return (
              <g key={p.key}>
                <line className="wl-range" x1={cx} x2={cx} y1={y(pct(p.max))} y2={y(pct(p.min))} />
                <circle className={p.mean >= 1 ? 'wl-dot wl-dot--hi' : 'wl-dot wl-dot--s1'} cx={cx} cy={y(pct(p.mean))} r={5.5} />
                <rect
                  ref={roving.register(i)}
                  className="wl-hit"
                  x={cx - plotW / points.length / 2}
                  y={-4}
                  width={plotW / points.length}
                  height={plotH + 8}
                  role="img"
                  aria-label={name}
                  tabIndex={roving.active === i ? 0 : -1}
                  onPointerEnter={() => {
                    show(MARGIN.left + cx, MARGIN.top + y(pct(p.max)) - 8, p);
                  }}
                  onPointerLeave={hide}
                  onFocus={() => {
                    roving.setActive(i);
                    show(MARGIN.left + cx, MARGIN.top + y(pct(p.max)) - 8, p);
                  }}
                  onBlur={hide}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') hide();
                    else roving.onKeyDown(e, i);
                  }}
                />
                <text className="wl-axis" x={cx} y={plotH + 20} textAnchor="middle">
                  {p.label}
                </text>
                {showCounts && (
                  <text className="wl-axis wl-axis--strong" x={cx} y={plotH + 40} textAnchor="middle">
                    {`${p.above}/${p.years}`}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {tip && (
        <Tooltip x={tip.x} y={tip.y} width={width}>
          <strong>{tip.data.label}</strong>
          <span>{`mean ${signed(pct(tip.data.mean))}`}</span>
          <span>{`range ${signed(pct(tip.data.min))} to ${signed(pct(tip.data.max))}`}</span>
          <span>{`above average in ${tip.data.above} of ${tip.data.years} years`}</span>
        </Tooltip>
      )}
    </div>
  );
}
