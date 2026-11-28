export interface RankedBar {
  key: string;
  label: string;
  value: number | null;
  valueText: string;
  /** Secondary figure shown beside the value (e.g. a published rate or a share with its stated denominator). */
  note?: string;
  highlight?: boolean;
}

/**
 * Horizontal bars from a zero baseline, as plain accessible HTML (a list), so labels reflow on any width. The longest bar
 * defines 100%; a missing value is a dashed empty track with an em dash, never a zero-length bar.
 */
export function RankedBars({ items, label }: { items: readonly RankedBar[]; label: string }) {
  const max = Math.max(1, ...items.map((i) => i.value ?? 0));
  return (
    <ol className="wl-ranked" aria-label={label}>
      {items.map((item, i) => (
        <li key={item.key} className="wl-ranked__row">
          <span className="wl-ranked__label">{item.label}</span>
          <span className="wl-ranked__track" data-missing={item.value === null ? 'true' : undefined} aria-hidden="true">
            {item.value !== null && <span className="wl-ranked__bar" data-hi={item.highlight ? 'true' : undefined} style={{ transform: `scaleX(${item.value / max})`, animationDelay: `${i * 30}ms` }} />}
          </span>
          <span className="wl-ranked__value num">{item.valueText}</span>
          {item.note && <span className="wl-ranked__note">{item.note}</span>}
        </li>
      ))}
    </ol>
  );
}
