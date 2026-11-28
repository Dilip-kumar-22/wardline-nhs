import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell } from '../../src/lib/csv';
import { MISSING, fmtCompact, fmtDecimal, fmtInt, fmtPercent, fmtSignedInt, fmtSignedPercent, fmtValue, fyStamp, monthLong, monthShort, monthYear } from '../../src/lib/format';

describe('number formatting', () => {
  it('groups integers and uses a true minus sign', () => {
    expect(fmtInt(18_466_126)).toBe('18,466,126');
    expect(fmtInt(-2730)).toBe('−2,730');
    expect(fmtInt(1500.6)).toBe('1,501');
  });

  it('compacts large display numerals', () => {
    expect(fmtCompact(18_466_126)).toBe('18.5M');
    expect(fmtCompact(22_627_070)).toBe('22.6M');
    expect(fmtCompact(234_806)).toBe('234.8K');
    expect(fmtCompact(950)).toBe('950');
    expect(fmtCompact(-1_500_000)).toBe('−1.5M');
  });

  it('formats a fraction as a percentage and a percent change with a sign', () => {
    expect(fmtPercent(13_893_847 / 22_627_070)).toBe('61.4%');
    expect(fmtSignedPercent(0.31679)).toBe('+0.3%');
    expect(fmtSignedPercent(-0.0148)).toBe('−0.0%');
    expect(fmtSignedPercent(0)).toBe('0.0%');
    expect(fmtSignedInt(-2730)).toBe('−2,730');
    expect(fmtSignedInt(83)).toBe('+83');
    expect(fmtDecimal(4.35, 1)).toBe('4.4');
  });

  it('shows a missing value as an em dash, never as 0', () => {
    for (const unit of ['count', 'per_day', 'proportion', 'percent', 'per_100k', 'days', 'rank'] as const) {
      expect(fmtValue(null, unit)).toBe(MISSING);
    }
    expect(fmtValue(0, 'count')).toBe('0'); // a genuine zero is not confused with missing
  });

  it('one formatter drives every unit', () => {
    expect(fmtValue(1_620_726, 'count')).toBe('1,620,726');
    expect(fmtValue(52_281.48, 'per_day')).toBe('52,281');
    expect(fmtValue(0.614, 'proportion')).toBe('61.4%');
    expect(fmtValue(4.3, 'days')).toBe('4.3');
    expect(fmtValue(3, 'rank')).toBe('3');
  });
});

describe('date formatting', () => {
  it('formats ISO months and fiscal years', () => {
    expect(monthShort('2025-04')).toBe('Apr');
    expect(monthLong('2026-02')).toBe('February 2026');
    expect(monthYear('2025-12')).toBe('Dec 2025');
    expect(fyStamp('2025-26')).toBe('2025/26');
  });
});

describe('CSV export safety', () => {
  it.each(['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tTAB', '\rCR'])('neutralises a spreadsheet formula start: %j', (text) => {
    expect(csvCell(text).replace(/^"/, '').startsWith("'")).toBe(true);
  });

  it('keeps numbers numeric and null as an EMPTY cell (missing is never zero)', () => {
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(1_620_726)).toBe('1620726');
    expect(csvCell(null)).toBe('');
    expect(csvCell(Number.NaN)).toBe('');
    expect(csvCell(Number.POSITIVE_INFINITY)).toBe('');
  });

  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line1\nline2')).toBe('"line1\nline2"');
  });

  it('puts provenance metadata first and cannot be tricked by newlines in a value', () => {
    const csv = buildCsv([['source', 'NHS England HES\n=cmd|calc'], ['dataset mode', 'official_final']], ['month', 'count', 'status'], [['2025-04', 1_508_290, 'observed'], ['2025-05', null, 'missing']]);
    const lines = csv.split('\r\n');
    expect(lines.slice(0, 2)).toEqual(['# source: NHS England HES =cmd|calc', '# dataset mode: official_final']);
    expect(lines[2]).toBe('month,count,status');
    expect(lines[3]).toBe('2025-04,1508290,observed');
    expect(lines[4]).toBe('2025-05,,missing');
    expect(csv.endsWith('\r\n')).toBe(true);
  });
});
