import { scaleBand, scaleLinear } from 'd3-scale';
import { useId } from 'react';
import type { MethodMonth } from '../features/models';
import { fmtCompact, fmtInt, fmtPercent, monthLong, monthShort } from '../lib/format';
import { useContainerWidth, useRoving, useTip } from './hooks';
import { Tooltip } from './Tooltip';

const KEYS = ['elective', 'emergency', 'other'] as const;
type Key = (typeof KEYS)[number];
const LABEL: Record<Key, string> = { elective: 'Elective', emergency: 'Emergency', other: 'Other (as published)' };
const ROLE: Record<Key, string> = { elective: 's1', emergency: 'hi', other: 's2' };
const MARGIN = { top: 28, right: 12, bottom: 56, left: 50 };

/**
 * Monthly FAEs split by published admission method, stacked from a zero baseline. The stack's height IS the published
 * monthly total (the three parts reconcile to it in the pipeline). Parts are separated by a 2px gap; "Other" is hatched so
 * the three are distinguishable without colour.
 */
export function StackedBars({ data, visible }: { data: readonly MethodMonth[]; visible: Readonly<Record<Key, boolean>> }) {
  const [ref, width] = useContainerWidth();
  const { tip, show, hide } = useTip<MethodMonth>();
  const roving = useRoving(data.length);
  const titleId = useId();
  const height = Math.round(Math.min(380, Math.max(280, width * 0.5)));
  const plotW = width - MARGIN.left - MARGIN.right;
  const plotH = height - MARGIN.top - MARGIN.bottom;
  const shown = KEYS.filter((k) => visible[k]);
  const sum = (m: MethodMonth): number => shown.reduce((acc, k) => acc + (m[k] ?? 0), 0);
  const y = scaleLinear().domain([0, Math.max(1, ...data.map(sum))]).nice(4).range([plotH, 0]);
  const x = scaleBand().domain(data.map((d) => d.month)).range([0, plotW]).paddingInner(0.28).paddingOuter(0.1);
  const narrow = plotW < 420;

  return (
    <div ref={ref} className="wl-chart__frame">
      <svg width={width} height={height} role="group" aria-labelledby={titleId} className="wl-svg">
        <defs>
          <pattern id={`${titleId}-hatch`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" className="wl-hatch-bg" />
            <line x1="0" y1="0" x2="0" y2="6" className="wl-hatch-line" />
          </pattern>
        </defs>
        <title id={titleId}>Finished admission episodes per month by admission method, stacked from zero</title>
        <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
          <text className="wl-axis-title" x={-MARGIN.left + 4} y={-12}>
            FAE per month
          </text>
          {y.ticks(4).map((t) => (
            <g key={t}>
              <line className="wl-grid" x1={0} x2={plotW} y1={y(t)} y2={y(t)} data-zero={t === 0 ? 'true' : undefined} />
              <text className="wl-axis" x={-8} y={y(t)} dy="0.32em" textAnchor="end">
                {fmtCompact(t)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const bx = x(d.month) ?? 0;
            const bw = x.bandwidth();
            let acc = 0;
            return (
              <g key={d.month}>
                {shown.map((k) => {
                  const v = d[k];
                  if (v === null) return <rect key={k} className="wl-gap" x={bx} y={0} width={bw} height={plotH} />;
                  const y1 = y(acc + v);
                  const y0 = y(acc);
                  acc += v;
                  return (
                    <rect
                      key={k}
                      className={`wl-seg-bar wl-seg-bar--${ROLE[k]}`}
                      x={bx}
                      y={y1}
                      width={bw}
                      height={Math.max(0, y0 - y1)}
                      // Inline style, not the fill attribute: the stylesheet's .wl-seg-bar fill would override an attribute.
                      style={{ animationDelay: `${i * 22}ms`, ...(k === 'other' ? { fill: `url(#${titleId}-hatch)` } : {}) }}
                    />
                  );
                })}
                <rect
                  ref={roving.register(i)}
                  className="wl-hit"
                  x={bx - 2}
                  y={-4}
                  width={bw + 4}
                  height={plotH + 8}
                  role="img"
                  aria-label={`${monthLong(d.month)}: ${shown.map((k) => `${LABEL[k]} ${d[k] === null ? 'not observed' : fmtInt(d[k])}`).join(', ')}`}
                  tabIndex={roving.active === i ? 0 : -1}
                  onPointerEnter={() => {
                    show(MARGIN.left + bx + bw / 2, MARGIN.top + y(sum(d)) - 6, d);
                  }}
                  onPointerLeave={hide}
                  onFocus={() => {
                    roving.setActive(i);
                    show(MARGIN.left + bx + bw / 2, MARGIN.top + y(sum(d)) - 6, d);
                  }}
                  onBlur={hide}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') hide();
                    else roving.onKeyDown(e, i);
                  }}
                />
                <text className="wl-axis" x={bx + bw / 2} y={plotH + 20} textAnchor="middle">
                  {narrow ? monthShort(d.month).slice(0, 1) : monthShort(d.month)}
                </text>
                {(d.month.endsWith('-04') || d.month.endsWith('-01')) && (
                  <text className="wl-axis wl-axis--year" x={bx + bw / 2} y={plotH + 40} textAnchor={d.month.endsWith('-04') ? 'start' : 'middle'}>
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
          {KEYS.map((k) => (
            <span key={k}>{`${LABEL[k]}: ${tip.data[k] === null ? 'not observed' : `${fmtInt(tip.data[k])} (${tip.data.total ? fmtPercent((tip.data[k] ?? 0) / tip.data.total) : '—'})`}`}</span>
          ))}
          <span>{`Published total: ${tip.data.total === null ? 'not observed' : fmtInt(tip.data.total)}`}</span>
        </Tooltip>
      )}
    </div>
  );
}

export const METHOD_KEYS = KEYS;
export const METHOD_LABEL = LABEL;
export const METHOD_ROLE = ROLE;
export type MethodKey = Key;
