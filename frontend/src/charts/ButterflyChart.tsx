import { scaleLinear } from 'd3-scale';
import { useId } from 'react';
import { fmtCompact, fmtInt, fmtPercent } from '../lib/format';
import { useContainerWidth, useRoving, useTip } from './hooks';
import { Tooltip } from './Tooltip';

export interface ButterflyRow {
  label: string;
  left: number | null;
  right: number | null;
  total: number | null;
  /** Share of the table's published total, from the pipeline (optional). */
  share: number | null;
  /** A category outside the age scale (e.g. Unknown) is drawn after a gap, not ranked with the others. */
  detached?: boolean;
}

interface Props {
  rows: readonly ButterflyRow[];
  leftLabel: string;
  rightLabel: string;
  unit: string; // "FCEs" / "critical-care records"
  title: string;
  /** Height of one age band; the presentation lowers it on a short screen. */
  row?: number;
}

const ROW = 22;
const TOP = 44;

/**
 * Population-pyramid-style composition of two published columns across ordered categories. Bars start at a shared zero
 * on both sides (same scale), values are counts of EPISODES (never people), and the unclassified row is separated.
 */
export function ButterflyChart({ rows, leftLabel, rightLabel, unit, title, row = ROW }: Props) {
  const [ref, width] = useContainerWidth();
  const { tip, show, hide } = useTip<ButterflyRow>();
  const roving = useRoving(rows.length);
  const titleId = useId();
  const narrow = width < 460;
  const labelW = narrow ? 44 : 64;
  const half = (width - labelW - 24) / 2;
  const maxV = Math.max(1, ...rows.flatMap((r) => [r.left ?? 0, r.right ?? 0]));
  const s = scaleLinear().domain([0, maxV]).nice(4).range([0, half]);
  const cx = width / 2;
  const gapAfter = rows.findIndex((r) => r.detached);
  const yOf = (i: number): number => TOP + i * row + (gapAfter >= 0 && i >= gapAfter ? 14 : 0);
  const height = yOf(rows.length) + 34;
  const ticks = s.ticks(3).filter((t) => t > 0);

  return (
    <div ref={ref} className="wl-chart__frame">
      <svg width={width} height={height} role="group" aria-labelledby={titleId} className="wl-svg">
        <title id={titleId}>{title}</title>
        <text className="wl-axis-title" x={cx - labelW / 2 - 4} y={18} textAnchor="end">
          {`← ${leftLabel}`}
        </text>
        <text className="wl-axis-title" x={cx + labelW / 2 + 4} y={18} textAnchor="start">
          {`${rightLabel} →`}
        </text>
        {ticks.map((t) => (
          <g key={t}>
            <line className="wl-grid" x1={cx - labelW / 2 - s(t)} x2={cx - labelW / 2 - s(t)} y1={TOP - 8} y2={yOf(rows.length) - 4} />
            <line className="wl-grid" x1={cx + labelW / 2 + s(t)} x2={cx + labelW / 2 + s(t)} y1={TOP - 8} y2={yOf(rows.length) - 4} />
            <text className="wl-axis" x={cx - labelW / 2 - s(t)} y={yOf(rows.length) + 12} textAnchor="middle">
              {fmtCompact(t)}
            </text>
            <text className="wl-axis" x={cx + labelW / 2 + s(t)} y={yOf(rows.length) + 12} textAnchor="middle">
              {fmtCompact(t)}
            </text>
          </g>
        ))}
        {gapAfter >= 0 && <line className="wl-rule" x1={4} x2={width - 4} y1={yOf(gapAfter) - 11} y2={yOf(gapAfter) - 11} strokeDasharray="3 4" />}
        {rows.map((r, i) => {
          const y = yOf(i);
          const aria = `${r.label}: ${leftLabel} ${r.left === null ? 'not observed' : fmtInt(r.left)}, ${rightLabel} ${r.right === null ? 'not observed' : fmtInt(r.right)} ${unit}`;
          return (
            <g key={r.label}>
              <text className="wl-axis wl-axis--strong" x={cx} y={y + row / 2} dy="0.32em" textAnchor="middle">
                {r.label}
              </text>
              {r.left === null ? (
                <rect className="wl-gap" x={cx - labelW / 2 - 24} y={y + 3} width={24} height={row - 6} />
              ) : (
                <rect className="wl-pbar wl-pbar--left" x={cx - labelW / 2 - s(r.left)} y={y + 3} width={s(r.left)} height={row - 6} style={{ animationDelay: `${i * 18}ms` }} />
              )}
              {r.right === null ? (
                <rect className="wl-gap" x={cx + labelW / 2} y={y + 3} width={24} height={row - 6} />
              ) : (
                <rect className="wl-pbar wl-pbar--right" x={cx + labelW / 2} y={y + 3} width={s(r.right)} height={row - 6} style={{ animationDelay: `${i * 18}ms` }} />
              )}
              <rect
                ref={roving.register(i)}
                className="wl-hit"
                x={2}
                y={y}
                width={width - 4}
                height={row}
                role="img"
                aria-label={aria}
                tabIndex={roving.active === i ? 0 : -1}
                onPointerEnter={() => {
                  show(cx, y - 4, r);
                }}
                onPointerLeave={hide}
                onFocus={() => {
                  roving.setActive(i);
                  show(cx, y - 4, r);
                }}
                onBlur={hide}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') hide();
                  else roving.onKeyDown(e, i);
                }}
              />
            </g>
          );
        })}
      </svg>
      {tip && (
        <Tooltip x={tip.x} y={tip.y} width={width}>
          <strong>{`Age ${tip.data.label}`}</strong>
          <span>{`${leftLabel}: ${tip.data.left === null ? 'not observed' : fmtInt(tip.data.left)}`}</span>
          <span>{`${rightLabel}: ${tip.data.right === null ? 'not observed' : fmtInt(tip.data.right)}`}</span>
          <span>{`Total: ${tip.data.total === null ? 'not observed' : fmtInt(tip.data.total)} ${unit}`}</span>
          {tip.data.share !== null && <span>{`${fmtPercent(tip.data.share)} of the table total`}</span>}
        </Tooltip>
      )}
    </div>
  );
}
