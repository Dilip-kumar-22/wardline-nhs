/** Consistent number and date formatting (en-GB). A missing value is shown as an em dash, never as 0. */

const MINUS = '−';
const intFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

export const MISSING = '—';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** 1,234,567 (grouped, no decimals). */
export function fmtInt(n: number): string {
  return intFormat.format(Math.round(n)).replace('-', MINUS);
}

/** 18.5M, 234.8K, 950: for large display numerals; the exact value is always available beside or beneath. */
export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? MINUS : '';
  if (a >= 1_000_000) return `${sign}${(a / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${sign}${(a / 1_000).toFixed(1)}K`;
  return `${sign}${Math.round(a)}`;
}

export function fmtDecimal(n: number, digits = 1): string {
  return new Intl.NumberFormat('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n).replace('-', MINUS);
}

/** A FRACTION (0.614) as a percentage string ("61.4%"). */
export function fmtPercent(fraction: number, digits = 1): string {
  return `${fmtDecimal(fraction * 100, digits)}%`;
}

/** A value that is ALREADY a percentage (0.317) with an explicit sign ("+0.3%"). */
export function fmtSignedPercent(percent: number, digits = 1): string {
  const body = fmtDecimal(Math.abs(percent), digits);
  return `${percent < 0 ? MINUS : percent > 0 ? '+' : ''}${body}%`;
}

export function fmtSignedInt(n: number): string {
  return `${n < 0 ? MINUS : n > 0 ? '+' : ''}${intFormat.format(Math.abs(Math.round(n)))}`;
}

export function monthIndex(iso: string): number {
  return Number(iso.slice(5, 7)) - 1;
}

/** '2025-04' -> 'Apr' */
export function monthShort(iso: string): string {
  return MONTHS[monthIndex(iso)] ?? iso;
}

/** '2025-04' -> 'April 2025' */
export function monthLong(iso: string): string {
  return `${MONTHS_LONG[monthIndex(iso)] ?? iso} ${iso.slice(0, 4)}`;
}

/** '2025-04' -> 'Apr 2025' */
export function monthYear(iso: string): string {
  return `${monthShort(iso)} ${iso.slice(0, 4)}`;
}

/** '2025-26' -> '2025/26' (the identity stamp's form). */
export function fyStamp(fiscalYear: string): string {
  return fiscalYear.replace('-', '/');
}

export type ValueUnit = 'count' | 'population' | 'per_100k' | 'proportion' | 'days' | 'per_day' | 'percent' | 'rank';

/** One formatter for every unit, so a chart, its tooltip and its table can never disagree. */
export function fmtValue(value: number | null, unit: ValueUnit): string {
  if (value === null) return MISSING;
  switch (unit) {
    case 'count':
    case 'population':
    case 'per_day':
      return fmtInt(value);
    case 'per_100k':
      return fmtInt(value);
    case 'proportion':
      return fmtPercent(value);
    case 'percent':
      return fmtSignedPercent(value);
    case 'days':
      return fmtDecimal(value, 1);
    case 'rank':
      return String(Math.round(value));
  }
}
