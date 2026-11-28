/**
 * CSV export for chart data and the data inspector. Every file starts with `# key: value` metadata lines (scope, source,
 * status, release) so an export can never travel without its provenance (docs/ARCHITECTURE.md). Text cells that a spreadsheet could
 * execute as a formula (= + - @ tab CR) are neutralised with a leading apostrophe; numbers are written as numbers; a
 * null value is an EMPTY cell (missing is never zero).
 */
export type CsvCell = string | number | null;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: CsvCell): string {
  if (value === null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function metaLine(key: string, value: string): string {
  return `# ${key.replace(/[\r\n:]+/g, ' ')}: ${value.replace(/[\r\n]+/g, ' ')}`;
}

export function buildCsv(meta: readonly (readonly [string, string])[], header: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const lines = [...meta.map(([k, v]) => metaLine(k, v)), header.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadText(filename: string, text: string): void {
  if (typeof URL.createObjectURL !== 'function') return; // non-browser test environments
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/[^A-Za-z0-9._-]+/g, '_');
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
