import { useId } from 'react';
import type { MonthDatum } from '../features/models';
import { fmtDecimal, fmtInt, monthShort } from '../lib/format';
import { useContainerWidth } from './hooks';

const ROW = 24;
const TOP = 40;

/**
 * Rank shift: each month's rank by monthly COUNT (left) against its rank by COUNT PER CALENDAR DAY (right). Parallel lines
 * mean month length does not change the order; crossing lines show where it does. Highlighted months are named in the
 * sentence above the chart and drawn heavier (weight, not colour alone).
 */
export function RankSlope({ data, highlight, selected }: { data: readonly MonthDatum[]; highlight: readonly string[]; selected: string | null }) {
  const [ref, width] = useContainerWidth();
  const titleId = useId();
  const n = data.length;
  const labelW = width < 420 ? 74 : 108;
  const xl = labelW;
  const xr = width - labelW;
  const height = TOP + n * ROW + 8;
  const yOf = (rank: number): number => TOP + (rank - 1) * ROW + ROW / 2;
  const ordered = [...data].sort((a, b) => (a.rankCount ?? 99) - (b.rankCount ?? 99));
  const byRate = [...data].sort((a, b) => (a.rankPerDay ?? 99) - (b.rankPerDay ?? 99));
  return (
    <div ref={ref} className="wl-chart__frame">
      <svg width={width} height={height} role="img" aria-labelledby={titleId} className="wl-svg">
        <title id={titleId}>Each month&apos;s rank by monthly count compared with its rank by count per calendar day</title>
        <text className="wl-axis-title" x={0} y={14} textAnchor="start">
          By monthly count
        </text>
        <text className="wl-axis-title" x={width} y={14} textAnchor="end">
          By count per day
        </text>
        {data.map((d) => {
          if (d.rankCount === null || d.rankPerDay === null) return null;
          const hot = highlight.includes(d.month) || selected === d.month;
          return <line key={d.month} className="wl-slope" data-hot={hot ? 'true' : undefined} x1={xl + 8} x2={xr - 8} y1={yOf(d.rankCount)} y2={yOf(d.rankPerDay)} />;
        })}
        {ordered.map((d) => (
          <g key={`l-${d.month}`}>
            <circle className="wl-dot wl-dot--s1" cx={xl} cy={yOf(d.rankCount ?? 1)} r={4} data-hot={highlight.includes(d.month) || selected === d.month ? 'true' : undefined} />
            <text className="wl-axis" data-hot={highlight.includes(d.month) || selected === d.month ? 'true' : undefined} x={xl - 10} y={yOf(d.rankCount ?? 1)} dy="0.32em" textAnchor="end">
              {`${monthShort(d.month)} ${d.count === null ? '—' : `${fmtDecimal(d.count / 1e6, 2)}M`}`}
            </text>
          </g>
        ))}
        {byRate.map((d) => (
          <g key={`r-${d.month}`}>
            <circle className="wl-dot wl-dot--s1" cx={xr} cy={yOf(d.rankPerDay ?? 1)} r={4} data-hot={highlight.includes(d.month) || selected === d.month ? 'true' : undefined} />
            <text className="wl-axis" data-hot={highlight.includes(d.month) || selected === d.month ? 'true' : undefined} x={xr + 10} y={yOf(d.rankPerDay ?? 1)} dy="0.32em" textAnchor="start">
              {`${d.perDay === null ? '—' : fmtInt(d.perDay)} ${monthShort(d.month)}`}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
