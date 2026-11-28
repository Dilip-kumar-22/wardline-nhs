import { arc as d3arc, pie as d3pie } from 'd3-shape';
import { useId } from 'react';
import { fmtInt, fmtPercent } from '../lib/format';

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  role: 'hi' | 's1' | 's2';
}

/**
 * Two-category composition (e.g. ordinary vs day case), the only case where a ring is honest: the parts sum to a stated
 * published total. Counts and shares are listed beside it, so the arc is never the only carrier of the number.
 */
export function DonutChart({ slices, total, totalLabel, title }: { slices: readonly DonutSlice[]; total: number; totalLabel: string; title: string }) {
  const titleId = useId();
  const size = 200;
  const r = size / 2;
  const arcs = d3pie<DonutSlice>().sort(null).value((s) => s.value).padAngle(0.012)([...slices]);
  const gen = d3arc<(typeof arcs)[number]>().innerRadius(r * 0.64).outerRadius(r - 2);
  const lead = slices[0];
  return (
    <div className="wl-donut">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-labelledby={titleId} className="wl-svg wl-donut__svg">
        <title id={titleId}>{title}</title>
        <g transform={`translate(${r},${r})`}>
          {arcs.map((a, i) => (
            <path key={a.data.key} className={`wl-slice wl-slice--${a.data.role}`} d={gen(a) ?? ''} style={{ animationDelay: `${i * 90}ms` }} />
          ))}
        </g>
        {lead && (
          <text className="wl-donut__num" x={r} y={r + 6} textAnchor="middle">
            {fmtPercent(lead.value / total)}
          </text>
        )}
        {lead && (
          <text className="wl-axis" x={r} y={r + 28} textAnchor="middle">
            {lead.label.toLowerCase()}
          </text>
        )}
      </svg>
      <ul className="wl-donut__legend">
        {slices.map((s) => (
          <li key={s.key}>
            <span className={`wl-swatch wl-swatch--${s.role}`} aria-hidden="true" />
            <span className="wl-donut__lab">{s.label}</span>
            <span className="num">{`${fmtInt(s.value)} · ${fmtPercent(s.value / total)}`}</span>
          </li>
        ))}
        <li className="wl-donut__total">
          <span>{totalLabel}</span>
          <span className="num">{fmtInt(total)}</span>
        </li>
      </ul>
    </div>
  );
}
