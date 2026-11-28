import { scaleBand, scaleLinear } from 'd3-scale';
import { useId } from 'react';
import { fmtCompact, fmtInt, monthLong, monthShort } from '../lib/format';
import type { MonthDatum } from '../features/models';
import { useContainerWidth, useRoving, useTip } from './hooks';
import { Tooltip } from './Tooltip';

export type RhythmMode = 'count' | 'per_day';

interface Props {
  data: readonly MonthDatum[];
  mode: RhythmMode;
  selected: string | null;
  onSelect: (month: string | null) => void;
  /** Mean per-day rate over the months present (shown as a reference line in per-day mode). */
  meanPerDay: number | null;
  /** Upper bound on the drawn height; the presentation lowers it on a short screen. */
  maxHeight?: number;
}

const MARGIN = { top: 46, right: 12, bottom: 56, left: 50 };

export const metricOf = (d: MonthDatum, mode: RhythmMode): number | null => (mode === 'count' ? d.count : d.perDay);
const rankOf = (d: MonthDatum, mode: RhythmMode): number | null => (mode === 'count' ? d.rankCount : d.rankPerDay);

function textAnchor(x: number, plotW: number): 'start' | 'middle' | 'end' {
  return x < 44 ? 'start' : x > plotW - 44 ? 'end' : 'middle';
}

/** Monthly FAE as bars from a ZERO baseline; count and per-day share the same marks (a toggle re-scales them). */
export function MonthlyRhythmChart({ data, mode, selected, onSelect, meanPerDay, maxHeight = 380 }: Props) {
  const [ref, width] = useContainerWidth();
  const { tip, show, hide } = useTip<MonthDatum>();
  const roving = useRoving(data.length);
  const titleId = useId();

  const height = Math.round(Math.min(maxHeight, Math.max(Math.min(280, maxHeight), width * 0.5)));
  const plotW = width - MARGIN.left - MARGIN.right;
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const values = data.map((d) => metricOf(d, mode)).filter((v): v is number => v !== null);
  const yMax = Math.max(1, ...values, mode === 'per_day' ? (meanPerDay ?? 0) : 0);
  const y = scaleLinear().domain([0, yMax]).nice(4).range([plotH, 0]);
  const x = scaleBand().domain(data.map((d) => d.month)).range([0, plotW]).paddingInner(0.28).paddingOuter(0.1);
  const narrow = plotW < 420;
  const ofTotal = data.filter((d) => rankOf(d, mode) !== null).length;

  return (
    <div ref={ref} className="wl-chart__frame">
      <svg width={width} height={height} role="group" aria-labelledby={titleId} className="wl-svg">
        <title id={titleId}>{mode === 'count' ? 'Finished admission episodes per month' : 'Finished admission episodes per calendar day'}, by month</title>
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          <text className="wl-axis-title" x={-MARGIN.left + 4} y={-26}>
            {mode === 'count' ? 'FAE per month' : 'FAE per calendar day'}
          </text>
          {y.ticks(4).map((t) => (
            <g key={t}>
              <line className="wl-grid" x1={0} x2={plotW} y1={y(t)} y2={y(t)} data-zero={t === 0 ? 'true' : undefined} />
              <text className="wl-axis" x={-8} y={y(t)} dy="0.32em" textAnchor="end">
                {fmtCompact(t)}
              </text>
            </g>
          ))}
          {mode === 'per_day' && meanPerDay !== null && (
            <g>
              <line className="wl-mean" x1={0} x2={plotW} y1={y(meanPerDay)} y2={y(meanPerDay)} />
              <text className="wl-axis wl-axis--strong" x={plotW} y={y(meanPerDay) - 6} textAnchor="end">
                {`mean ${fmtInt(meanPerDay)} per day`}
              </text>
            </g>
          )}
          {data.map((d, i) => {
            const v = metricOf(d, mode);
            const rank = rankOf(d, mode);
            const bx = x(d.month) ?? 0;
            const bw = x.bandwidth();
            const cx = bx + bw / 2;
            const isPeak = rank === 1;
            const isTrough = rank !== null && rank === ofTotal;
            const isSelected = selected === d.month;
            // Each figure is stated on its own: a missing one is named as missing, never read out as 0.
            const countPart = d.count === null ? 'count not observed' : `${fmtInt(d.count)} admissions`;
            const ratePart = d.perDay === null ? 'per-day rate not available' : `${fmtInt(d.perDay)} per day`;
            const label = v === null ? `${monthLong(d.month)}: not observed` : `${monthLong(d.month)}: ${countPart} over ${d.days ?? '?'} days, ${ratePart}`;
            return (
              <g key={d.month}>
                {v === null ? (
                  <rect className="wl-gap" x={bx} y={0} width={bw} height={plotH} />
                ) : (
                  <rect
                    className="wl-bar"
                    data-role={isPeak ? 'peak' : isTrough ? 'trough' : 'normal'}
                    data-selected={isSelected ? 'true' : undefined}
                    x={bx}
                    y={0}
                    width={bw}
                    height={plotH}
                    style={{ transform: `scaleY(${plotH > 0 ? (plotH - y(v)) / plotH : 0})`, animationDelay: `${i * 22}ms` }}
                  />
                )}
                {v !== null &&
                  (isPeak || isTrough) &&
                  (() => {
                    // The flag clears the tallest neighbouring bar so it never overprints one; a leader joins it to its own bar.
                    const tops = [data[i - 1], d, data[i + 1]].flatMap((n) => {
                      const m = n ? metricOf(n, mode) : null;
                      return m === null ? [] : [y(m)];
                    });
                    const flagY = Math.min(y(v), ...tops) - 8;
                    const fx = Math.min(Math.max(cx, 4), plotW - 4);
                    return (
                      <g>
                        {flagY < y(v) - 12 && <line className="wl-rule" x1={cx} x2={cx} y1={flagY + 3} y2={y(v) - 2} />}
                        <text className="wl-flag" x={fx} y={flagY} textAnchor={textAnchor(cx, plotW)}>
                          <tspan x={fx} dy={-14}>
                            {isPeak ? (narrow ? 'HIGH' : 'HIGHEST') : narrow ? 'LOW' : 'LOWEST'}
                          </tspan>
                          <tspan x={fx} dy={14}>
                            {mode === 'count' ? fmtCompact(v) : fmtInt(v)}
                          </tspan>
                        </text>
                      </g>
                    );
                  })()}
                <rect
                  ref={roving.register(i)}
                  className="wl-hit"
                  x={bx - 2}
                  y={-4}
                  width={bw + 4}
                  height={plotH + 8}
                  role="button"
                  aria-pressed={isSelected}
                  aria-label={label}
                  tabIndex={roving.active === i ? 0 : -1}
                  onPointerEnter={() => {
                    show(MARGIN.left + cx, MARGIN.top + (v === null ? plotH : y(v)) - 6, d);
                  }}
                  onPointerLeave={hide}
                  onFocus={() => {
                    roving.setActive(i);
                    show(MARGIN.left + cx, MARGIN.top + (v === null ? plotH : y(v)) - 6, d);
                  }}
                  onBlur={hide}
                  onClick={() => {
                    onSelect(isSelected ? null : d.month);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(isSelected ? null : d.month);
                    } else if (e.key === 'Escape') {
                      hide();
                    } else {
                      roving.onKeyDown(e, i);
                    }
                  }}
                />
                <text className="wl-axis" x={cx} y={plotH + 20} textAnchor="middle">
                  {narrow ? monthShort(d.month).slice(0, 1) : monthShort(d.month)}
                </text>
                {(d.month.endsWith('-04') || d.month.endsWith('-01')) && (
                  <text className="wl-axis wl-axis--year" x={cx} y={plotH + 40} textAnchor={d.month.endsWith('-04') ? 'start' : 'middle'}>
                    {d.month.slice(0, 4)}
                  </text>
                )}
              </g>
            );
          })}
        </g>
      </svg>
      {tip && (
        <Tooltip x={tip.x} y={tip.y} width={width}>
          <strong>{monthLong(tip.data.month)}</strong>
          <span>{tip.data.count === null ? 'Not observed' : `${fmtInt(tip.data.count)} admissions`}</span>
          {tip.data.days !== null && tip.data.perDay !== null && <span>{`${tip.data.days} days · ${fmtInt(tip.data.perDay)} per day`}</span>}
          {tip.data.rankCount !== null && tip.data.rankPerDay !== null && <span>{`Rank ${tip.data.rankCount} by count · ${tip.data.rankPerDay} per day (1 = highest of ${data.length})`}</span>}
        </Tooltip>
      )}
    </div>
  );
}
