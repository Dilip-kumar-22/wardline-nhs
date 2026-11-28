import { useId, useMemo, useState } from 'react';
import { SegmentedControl } from '../../components/SegmentedControl';
import { MODES } from '../../data/dataMode';
import type { Dataset } from '../../data/dataset';
import type { Derived, Observation } from '../../data/schema';
import { buildCsv, downloadText } from '../../lib/csv';
import { fmtValue, MISSING } from '../../lib/format';

type Kind = 'observations' | 'derived';
type Row = Observation | Derived;
type SortKey = 'table' | 'measure' | 'dimension' | 'categories' | 'period' | 'value' | 'status' | 'unit';

const KIND_OPTIONS = [
  { value: 'observations', label: 'Published values' },
  { value: 'derived', label: 'Derived values' },
] as const;
const PAGE_SIZE = 25;

const isObs = (r: Row): r is Observation => 'table' in r;
const cats = (r: Row): string =>
  Object.entries(r.categories)
    .map(([k, v]) => `${k}=${v}`)
    .join(' · ') || '(total)';
const tableOf = (r: Row): string => (isObs(r) ? r.table : r.kind);

function sortValue(r: Row, key: SortKey): string | number {
  switch (key) {
    case 'table':
      return tableOf(r);
    case 'measure':
      return r.measure;
    case 'dimension':
      return r.dimension;
    case 'categories':
      return cats(r);
    case 'period':
      return r.period;
    case 'value':
      return r.value ?? Number.NEGATIVE_INFINITY; // missing sorts first; it is never treated as zero in the display
    case 'status':
      return r.status;
    case 'unit':
      return r.unit;
  }
}

/**
 * Every published and derived value in the bundle, filterable and sortable, with the workbook cell or the formula and input
 * ids of each. The export carries exactly the rows currently filtered, plus the scope lines every Wardline export has.
 */
export function DataInspector({ ds }: { ds: Dataset }) {
  const uid = useId();
  const [kind, setKind] = useState<Kind>('observations');
  const [table, setTable] = useState('all');
  const [measure, setMeasure] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'period', dir: 'asc' });
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const all: readonly Row[] = kind === 'observations' ? ds.observations : ds.derived;
  const tables = useMemo(() => [...new Set(all.map(tableOf))].sort(), [all]);
  const measures = useMemo(() => [...new Set(all.map((r) => r.measure))].sort(), [all]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = all.filter(
      (r) => (table === 'all' || tableOf(r) === table) && (measure === 'all' || r.measure === measure) && (q === '' || `${r.id} ${cats(r)} ${r.dimension} ${r.period}`.toLowerCase().includes(q)),
    );
    const sign = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = sortValue(a, sort.key);
      const y = sortValue(b, sort.key);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return c === 0 ? a.id.localeCompare(b.id) : sign * c;
    });
  }, [all, table, measure, query, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const selected = selectedId === null ? null : (all.find((r) => r.id === selectedId) ?? null);

  const reset = (): void => {
    setPage(0);
    setSelectedId(null);
  };
  const header = (key: SortKey, label: string) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button
        type="button"
        className="wl-sortbtn"
        onClick={() => {
          setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));
          setPage(0);
        }}
      >
        {label}
        <span aria-hidden="true">{sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}</span>
      </button>
    </th>
  );

  const exportRows = (): void => {
    downloadText(
      `wardline-${kind}-filtered.csv`,
      buildCsv(
        [
          ['dataset', ds.manifest.dataset_id],
          ['dataset mode', MODES[ds.manifest.mode].label],
          ['source sha256', ds.manifest.source.sha256],
          ['filter', `table=${table}; measure=${measure}; text=${query || '(none)'}`],
          ['rows', String(filtered.length)],
        ],
        ['id', 'table_or_kind', 'measure', 'dimension', 'categories', 'period', 'value', 'unit', 'status', 'workbook_cell_or_formula'],
        filtered.map((r) => [r.id, tableOf(r), r.measure, r.dimension, cats(r), r.period, r.value, r.unit, r.status, isObs(r) ? `${r.src.sheet}!${r.src.cell}` : r.formula]),
      ),
    );
  };

  return (
    <div className="wl-inspector">
      <div className="wl-inspector__controls">
        <SegmentedControl
          legend="Show"
          options={KIND_OPTIONS}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setTable('all');
            setMeasure('all');
            reset();
          }}
        />
        <label className="wl-field" htmlFor={`${uid}-t`}>
          <span>{kind === 'observations' ? 'Table' : 'Kind'}</span>
          <select
            id={`${uid}-t`}
            value={table}
            onChange={(e) => {
              setTable(e.target.value);
              reset();
            }}
          >
            <option value="all">All</option>
            {tables.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="wl-field" htmlFor={`${uid}-m`}>
          <span>Measure</span>
          <select
            id={`${uid}-m`}
            value={measure}
            onChange={(e) => {
              setMeasure(e.target.value);
              reset();
            }}
          >
            <option value="all">All</option>
            {measures.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="wl-field wl-field--grow" htmlFor={`${uid}-q`}>
          <span>Search id, category or period</span>
          <input
            id={`${uid}-q`}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              reset();
            }}
          />
        </label>
        <button type="button" className="wl-btn" onClick={exportRows}>
          Export {filtered.length} rows as CSV
        </button>
      </div>

      <p className="wl-inspector__count" aria-live="polite">
        {filtered.length === all.length ? `${all.length} rows` : `${filtered.length} of ${all.length} rows`}, page {current + 1} of {pages}. Missing values show as {MISSING}; they are never zero.
      </p>

      <div className="wl-tablewrap" tabIndex={0} role="region" aria-label="Data inspector table">
        <table className="wl-table">
          <caption className="sr-only">{kind === 'observations' ? 'Published values with workbook cell' : 'Derived values with formula'}</caption>
          <thead>
            <tr>
              {header('table', kind === 'observations' ? 'Table' : 'Kind')}
              {header('measure', 'Measure')}
              {header('dimension', 'Dimension')}
              {header('categories', 'Categories')}
              {header('period', 'Period')}
              {header('value', 'Value')}
              {header('unit', 'Unit')}
              {header('status', 'Status')}
              <th scope="col">Detail</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} data-selected={selectedId === r.id ? 'true' : undefined}>
                <th scope="row" className="wl-table__text">
                  {tableOf(r)}
                </th>
                <td className="wl-table__text">{r.measure}</td>
                <td className="wl-table__text">{r.dimension}</td>
                <td className="wl-table__text">{cats(r)}</td>
                <td className="wl-table__text">{r.period}</td>
                <td className="num">{r.value === null ? MISSING : fmtValue(r.value, r.unit)}</td>
                <td className="wl-table__text">{r.unit}</td>
                <td className="wl-table__text">{r.status}</td>
                <td className="wl-table__text">
                  <button
                    type="button"
                    className="wl-btn wl-btn--ghost"
                    aria-pressed={selectedId === r.id}
                    onClick={() => {
                      setSelectedId(selectedId === r.id ? null : r.id);
                    }}
                  >
                    {selectedId === r.id ? 'Hide' : 'Trace'}
                    <span className="sr-only"> {r.id}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="wl-inspector__pager">
        <button
          type="button"
          className="wl-btn wl-btn--ghost"
          disabled={current === 0}
          onClick={() => {
            setPage(current - 1);
          }}
        >
          Previous
        </button>
        <button
          type="button"
          className="wl-btn wl-btn--ghost"
          disabled={current >= pages - 1}
          onClick={() => {
            setPage(current + 1);
          }}
        >
          Next
        </button>
      </div>

      {selected && (
        <aside className="wl-trace" aria-label="Traceability for the selected row">
          <h3>Where this value comes from</h3>
          <dl>
            <dt>Row id</dt>
            <dd>
              <code>{selected.id}</code>
            </dd>
            {isObs(selected) ? (
              <>
                <dt>Workbook cell</dt>
                <dd>
                  {selected.src.sheet}, cell {selected.src.cell}: row &ldquo;{selected.src.row_label}&rdquo;, column &ldquo;{selected.src.col_label}&rdquo;
                </dd>
                <dt>Definition</dt>
                <dd>{selected.definition}</dd>
              </>
            ) : (
              <>
                <dt>Formula</dt>
                <dd>{selected.formula}</dd>
                <dt>Computed from</dt>
                <dd>
                  <ul>
                    {selected.inputs.map((id) => (
                      <li key={id}>
                        <code>{id}</code>
                      </li>
                    ))}
                  </ul>
                </dd>
                {selected.note && (
                  <>
                    <dt>Note</dt>
                    <dd>{selected.note}</dd>
                  </>
                )}
              </>
            )}
            <dt>Status</dt>
            <dd>{selected.status}</dd>
          </dl>
        </aside>
      )}
    </div>
  );
}
