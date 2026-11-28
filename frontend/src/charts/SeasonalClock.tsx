import { scaleLinear } from 'd3-scale';
import { arc as d3arc } from 'd3-shape';
import { useId } from 'react';
import type { MonthDatum } from '../features/models';
import { fmtCompact, fmtInt, monthIndex, monthLong, monthShort } from '../lib/format';
import { useContainerWidth, useRoving, useTip } from './hooks';
import { metricOf, type RhythmMode } from './MonthlyRhythmChart';
import { Tooltip } from './Tooltip';

interface Props {
  data: readonly MonthDatum[];
  mode: RhythmMode;
  selected: string | null;
  onSelect: (month: string | null) => void;
}

const GAP = (2 * Math.PI) / 180; // 2 degrees between wedges
const STEP = Math.PI / 6; // 30 degrees per month

/**
 * The twelve calendar months around a dial, January at twelve o'clock, clockwise. Each wedge reaches out from a fixed inner
 * ring in proportion to its value (zero at the ring, never truncated). The dial is a way to see that the year is a cycle; it
 * cannot show that the cycle repeats: the data is a single fiscal year, so each month appears once.
 */
export function SeasonalClock({ data, mode, selected, onSelect }: Props) {
  const [ref, width] = useContainerWidth();
  const { tip, show, hide } = useTip<MonthDatum>();
  const titleId = useId();
  const ordered = [...data].sort((a, b) => monthIndex(a.month) - monthIndex(b.month));
  const roving = useRoving(ordered.length);
  const calendarMonths = new Set(ordered.map((d) => monthIndex(d.month)));
  const duplicated = calendarMonths.size !== ordered.length;

  const size = Math.max(280, Math.min(width, 480));
  const cx = width / 2;
  const cy = size / 2;
  const rOuter = size / 2 - 38;
  const rInner = rOuter * 0.3;
  const values = ordered.map((d) => metricOf(d, mode)).filter((v): v is number => v !== null);
  const r = scaleLinear()
    .domain([0, Math.max(1, ...values)])
    .nice(3)
    .range([rInner, rOuter]);
  const ticks = r.ticks(3).filter((t) => t > 0);
  const fmt = (v: number): string => (mode === 'count' ? fmtCompact(v) : fmtInt(v));

  if (duplicated) {
    return <p className="wl-notice">The clock needs exactly one value per calendar month. This bundle holds more than one observation for some months, and combining years is not implemented.</p>;
  }

  const rankKey = mode === 'count' ? 'rankCount' : 'rankPerDay';
  const ranked = ordered.filter((d) => d[rankKey] !== null).length;
  const polar = (angle: number, radius: number): [number, number] => [cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)];

  return (
    <div ref={ref} className="wl-chart__frame">
      <svg width={width} height={size} role="group" aria-labelledby={titleId} className="wl-svg">
        <title id={titleId}>{mode === 'count' ? 'Finished admission episodes per month' : 'Finished admission episodes per calendar day'}, twelve calendar months on a dial, January at the top</title>
        {ticks.map((t) => (
          <circle key={t} className="wl-grid" cx={cx} cy={cy} r={r(t)} fill="none" />
        ))}
        <circle className="wl-rule" cx={cx} cy={cy} r={rInner} fill="none" />
        {ordered.map((d, i) => {
          const m = monthIndex(d.month);
          const centre = m * STEP;
          const v = metricOf(d, mode);
          const rank = d[rankKey];
          const isPeak = rank === 1;
          const isTrough = rank !== null && rank === ranked;
          const isSelected = selected === d.month;
          const wedge = d3arc()({ innerRadius: rInner, outerRadius: v === null ? rOuter : r(v), startAngle: centre - STEP / 2 + GAP / 2, endAngle: centre + STEP / 2 - GAP / 2 });
          const [lx, ly] = polar(centre, rOuter + 18);
          const countPart = d.count === null ? 'count not observed' : `${fmtInt(d.count)} admissions`;
          const ratePart = d.perDay === null ? 'per-day rate not available' : `${fmtInt(d.perDay)} per day`;
          const label = v === null ? `${monthLong(d.month)}: not observed` : `${monthLong(d.month)}: ${countPart} over ${d.days ?? '?'} days, ${ratePart}`;
          const anchor = Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end';
          const [tx, ty] = polar(centre, v === null ? rOuter : r(v));
          return (
            <g key={d.month} transform={`translate(${cx},${cy})`}>
              <path
                ref={roving.register(i)}
                className={v === null ? 'wl-gap' : 'wl-wedge'}
                data-role={isPeak ? 'peak' : isTrough ? 'trough' : 'normal'}
                data-selected={isSelected ? 'true' : undefined}
                d={wedge ?? ''}
                role="button"
                aria-pressed={isSelected}
                aria-label={label}
                tabIndex={roving.active === i ? 0 : -1}
                onPointerEnter={() => {
                  show(tx, ty - 6, d);
                }}
                onPointerLeave={hide}
                onFocus={() => {
                  roving.setActive(i);
                  show(tx, ty - 6, d);
                }}
                onBlur={hide}
                onClick={() => {
                  onSelect(isSelected ? null : d.month);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(isSelected ? null : d.month);
                  } else if (e.key === 'Escape') hide();
                  else roving.onKeyDown(e, i);
                }}
              />
              <text className="wl-axis" data-hot={isPeak || isTrough || isSelected ? 'true' : undefined} x={lx - cx} y={ly - cy} dy="0.32em" textAnchor={anchor}>
                {monthShort(d.month)}
              </text>
            </g>
          );
        })}
        {/* Value labels sit above the wedges and carry a halo, so a dark wedge never hides them. */}
        {ticks.map((t) => (
          <text key={t} className="wl-axis wl-axis--halo" x={cx + 4} y={cy - r(t) - 3}>
            {fmt(t)}
          </text>
        ))}
        <text className="wl-axis-title" x={cx} y={cy - 4} textAnchor="middle">
          {mode === 'count' ? 'FAE / month' : 'FAE / day'}
        </text>
        <text className="wl-axis" x={cx} y={cy + 14} textAnchor="middle">
          one fiscal year
        </text>
      </svg>
      {tip && (
        <Tooltip x={tip.x} y={tip.y} width={width}>
          <strong>{monthLong(tip.data.month)}</strong>
          <span>{tip.data.count === null ? 'count not observed' : `${fmtInt(tip.data.count)} FAEs`}</span>
          <span>{tip.data.perDay === null ? 'per-day rate not available' : `${fmtInt(tip.data.perDay)} per calendar day`}</span>
        </Tooltip>
      )}
    </div>
  );
}
