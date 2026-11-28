import { useId } from 'react';

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

/**
 * A native radio group styled as a segmented control (one tab stop, arrow keys, correct semantics). Used for every
 * chart mode switch (count / per day, absolute / index, ...). Changing it re-scales existing marks; it never fakes values.
 */
export function SegmentedControl<T extends string>({ legend, options, value, onChange }: { legend: string; options: readonly SegmentOption<T>[]; value: T; onChange: (next: T) => void }) {
  const name = useId();
  return (
    <fieldset className="wl-seg">
      <legend className="wl-seg__legend">{legend}</legend>
      <div className="wl-seg__row">
        {options.map((option) => (
          <label key={option.value} className="wl-seg__opt">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => {
                onChange(option.value);
              }}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
