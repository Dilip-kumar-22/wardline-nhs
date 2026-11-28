import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { webcrypto } from 'node:crypto';
import { MemoryRouter } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { DataProvider } from '../../src/app/data-context';
import { ThemeProvider } from '../../src/app/theme-context';
import { parseBundle } from '../../src/data/bundle';
import type { Dataset } from '../../src/data/dataset';
import { at, loadRealDataset, tampered } from '../helpers/bundle';

let real: Dataset;
beforeAll(async () => {
  // jsdom does not expose Node's WebCrypto; the loader hashes with crypto.subtle exactly as a browser does.
  vi.stubGlobal('crypto', webcrypto);
  real = await loadRealDataset();
});

function renderPage(path: string, dataset: Dataset = real) {
  return render(
    <ThemeProvider>
      <DataProvider initialState={{ status: 'ready', dataset }}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </DataProvider>
    </ThemeProvider>,
  );
}

/** An element a test requires: fail with a clear message instead of asserting non-null. */
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('test: expected element is missing');
  return value;
}

const PATHS = ['/', '/seasonal', '/patients', '/pathways', '/evidence', '/forecast', '/methodology'] as const;

describe.each(PATHS)('page %s renders from the verified bundle', (path) => {
  it('shows no placeholder or broken value anywhere', () => {
    renderPage(path);
    const text = document.body.textContent;
    expect(text).not.toMatch(/NaN|undefined|\[object Object\]|Infinity/);
    expect(screen.getByRole('status')).toHaveTextContent('Official · annual release');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('Overview', () => {
  it('prints the published headline totals with their source cell, and episodes-not-patients wording', () => {
    renderPage('/');
    const totals = screen.getByRole('region', { name: /Headline totals/ });
    expect(within(totals).getByText('18,466,126')).toBeInTheDocument();
    expect(within(totals).getByText('22,627,070')).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Summary table 1, cell C22/);
    expect(document.body.textContent).toMatch(/episodes, not patients/);
  });

  it('states the verified Feb-versus-Aug finding from the data, not from typed text', () => {
    renderPage('/');
    const note = document.body.textContent;
    expect(note).toMatch(/February 2026 is the lowest month \(1,441,869 FAEs\)/);
    expect(note).toMatch(/August 2025 at 47,692 a day/);
  });

  it('keeps chart and table identical: the monthly table lists all twelve months with the same values', async () => {
    const user = userEvent.setup();
    renderPage('/');
    const card = screen.getByRole('figure', { name: 'Admission rhythm' });
    await user.click(within(card).getByText('View as table'));
    const table = within(card).getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(13); // header + 12 months
    expect(within(table).getByRole('row', { name: /Feb 2026/ })).toHaveTextContent('1,441,869');
  });

  it('says a single fiscal year is not evidence of recurring seasonality', () => {
    renderPage('/');
    expect(document.body.textContent).toMatch(/within-year view, not evidence of recurring seasonality/);
  });
});

describe('missing is never zero', () => {
  it('an unobserved month renders as an em dash in the table, not 0', async () => {
    const raw = await tampered(({ observations }) => {
      const row = observations.rows.find((r) => r.table === 'ST3' && r.measure === 'FAE' && r.dimension === 'total' && r.period === '2025-08');
      Object.assign(at([row ?? {}], 0), { status: 'missing', value: null });
    });
    const dataset = await parseBundle(raw.manifest, raw.files);
    const user = userEvent.setup();
    renderPage('/', dataset);
    const card = screen.getByRole('figure', { name: 'Admission rhythm' });
    await user.click(within(card).getByText('View as table'));
    const aug = within(within(card).getByRole('table')).getByRole('row', { name: /Aug 2025/ });
    expect(aug).toHaveTextContent('—');
    expect(aug).not.toHaveTextContent(/\b0\b/);
  });
});

describe('Seasonal', () => {
  it('labels itself a within-year view and flags partial seasons instead of comparing them', () => {
    renderPage('/seasonal');
    expect(document.body.textContent).toMatch(/within-year activity view/);
    expect(screen.getAllByText(/Partial \(\d of 3 months\)/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('heading', { name: /Recurring seasonal pattern/ })).toBeInTheDocument();
  });
});

describe('Patients', () => {
  it('reports each documented source gap beside its chart rather than assigning it to a group', () => {
    renderPage('/patients');
    const text = document.body.textContent;
    expect(text).toMatch(/28,198 FCEs/);
    expect(text).toMatch(/1,660 records/);
    expect(text).toMatch(/577,969 FAEs/);
    expect(text).toMatch(/episodes, not people/);
  });

  it('keeps critical-care records in their own figure, apart from consultant episodes', () => {
    renderPage('/patients');
    expect(screen.getByRole('figure', { name: 'Consultant episodes by age and sex' })).toBeInTheDocument();
    expect(screen.getByRole('figure', { name: 'Adult critical-care records by age and sex' })).toBeInTheDocument();
  });
});

describe('Pathways', () => {
  it('does not claim a flow diagram, and labels the remainder as not published', () => {
    renderPage('/pathways');
    expect(document.body.textContent).toMatch(/no flow diagram/);
    expect(document.body.textContent).toMatch(/do not add up to all admissions/);
  });
});

describe('Data & methods', () => {
  it('lists the four documented gaps and reports that no check failed', () => {
    renderPage('/evidence');
    for (const id of ['GAP-ST1-METHOD', 'GAP-ST2-SEX', 'GAP-ST4-IMD', 'GAP-ST7-SEX']) {
      expect(screen.getByRole('region', { name: new RegExp(id) })).toBeInTheDocument();
    }
    expect(document.body.textContent).toMatch(/none failed/);
  });

  it('shows the source hash and states that release status is not verified', () => {
    renderPage('/evidence');
    expect(document.body.textContent).toMatch(/[0-9A-F]{64}/);
    expect(document.body.textContent).toMatch(/Not verified/);
  });

  it('inspector: filters rows, traces a value to its workbook cell, and exports the filtered rows', async () => {
    const user = userEvent.setup();
    renderPage('/evidence');
    expect(screen.getByText(/378 rows, page 1 of 16/)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Search id, category or period/), 'imd_decile');
    expect(screen.getByText(/of 378 rows/)).toBeInTheDocument();
    const trace = screen.getAllByRole('button', { name: /^Trace/ })[0];
    if (!trace) throw new Error('no Trace button');
    await user.click(trace);
    const panel = screen.getByRole('complementary', { name: 'Traceability for the selected row' });
    expect(panel).toHaveTextContent(/Workbook cell/);
    expect(panel).toHaveTextContent(/cell [A-Z]+\d+/);
    expect(screen.getByRole('button', { name: /^Export \d+ rows as CSV/ })).toBeInTheDocument();
  });

  it('inspector: derived rows carry a formula and the ids of their inputs', async () => {
    const user = userEvent.setup();
    renderPage('/evidence');
    await user.click(screen.getByLabelText('Derived values'));
    await user.click(screen.getAllByRole('button', { name: /^Trace/ })[0] ?? screen.getByText('never'));
    const panel = screen.getByRole('complementary', { name: 'Traceability for the selected row' });
    expect(panel).toHaveTextContent(/Formula/);
    expect(panel).toHaveTextContent(/Computed from/);
  });
});

describe('Forecast', () => {
  it('reads readiness from the bundle: 12 of 36 months, not ready, and no forecast figure', () => {
    renderPage('/forecast');
    expect(screen.getByRole('heading', { name: /Forecast unavailable/ })).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('12 months, Apr 2025 to Mar 2026')).toBeInTheDocument();
    expect(within(table).getByText('36 months (3 full cycles)')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(document.body.textContent).toMatch(/Nothing below has been run/);
  });
});


describe('the admission-method story is the same on every page and matches the workbook', () => {
  it('ST3 elective + emergency + other equals the published total in every month', async () => {
    const { methodMonthly } = await import('../../src/features/models');
    const months = methodMonthly(real);
    expect(months).toHaveLength(12);
    for (const m of months) expect((m.elective ?? NaN) + (m.emergency ?? NaN) + (m.other ?? NaN)).toBe(m.total);
  });

  it('Overview does not claim the methods fail to sum, or that the source never publishes the remainder', () => {
    renderPage('/');
    const text = document.body.textContent;
    expect(text).not.toMatch(/do not sum to the monthly total/);
    expect(text).not.toMatch(/does not publish it as a category/);
    expect(text).not.toMatch(/not published\)/);
  });

  it("Overview states from the data that the monthly 'Other' column sums to the annual remainder", async () => {
    const user = userEvent.setup();
    renderPage('/');
    const card = screen.getByRole('figure', { name: /admissions began/ });
    await user.click(within(card).getByText('How to read this chart'));
    expect(card).toHaveTextContent(/'Other' column, and its twelve months sum to the same figure/);
  });
});

describe('a value the pipeline could not compute is shown as a dash, never as 0', () => {
  it('Seasonal: an unavailable season rate renders as an em dash', async () => {
    const raw = await tampered(({ derived }) => {
      const row = derived.rows.find((r) => r.kind === 'season_daily_rate');
      if (!row) throw new Error('no season row');
      Object.assign(row, { status: 'unavailable', value: null });
    });
    renderPage('/seasonal', await parseBundle(raw.manifest, raw.files));
    const table = screen.getByRole('table', { name: /FAE by meteorological season/ });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.filter((r) => r.textContent.includes('—'))).toHaveLength(1); // exactly the tampered season
    expect(rows).toHaveLength(5);
    expect(table.textContent).not.toMatch(/\bundefined\b|NaN/);
  });

  it('Overview chart: a missing per-day rate is announced as unavailable, not as "0 per day"', async () => {
    const raw = await tampered(({ derived }) => {
      const row = derived.rows.find((r) => r.kind === 'daily_rate' && r.measure === 'FAE' && r.dimension === 'total' && r.period === '2025-08');
      if (!row) throw new Error('no daily-rate row');
      Object.assign(row, { status: 'unavailable', value: null });
    });
    renderPage('/', await parseBundle(raw.manifest, raw.files));
    const bar = screen.getByRole('button', { name: /August 2025/ });
    const label = bar.getAttribute('aria-label') ?? '';
    expect(label).toMatch(/per-day rate not available/);
    expect(label).not.toMatch(/\b0 per day/);
  });
});


describe('Seasonal clock and terrain state', () => {
  it('draws one keyboard-reachable wedge per calendar month, with the same names as the table', async () => {
    const user = userEvent.setup();
    renderPage('/seasonal');
    const card = screen.getByRole('figure', { name: /Seasonal clock/ });
    const wedges = within(card).getAllByRole('button', { name: /admissions over \d+ days/ });
    expect(wedges).toHaveLength(12);
    expect(wedges.filter((w) => w.getAttribute('tabindex') === '0')).toHaveLength(1); // roving: one tab stop
    expect(wedges[0]).toHaveAccessibleName(/January 2026: .* admissions over 31 days/); // January is at the top of the dial
    wedges[0]?.focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(wedges[1]);
    await user.keyboard('{Enter}');
    expect(wedges[1]).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(card).getByText('View as table'));
    expect(within(within(card).getByRole('table')).getAllByRole('row')).toHaveLength(13);
  });

  it('says the clock cannot show recurrence', async () => {
    const user = userEvent.setup();
    renderPage('/seasonal');
    const card = screen.getByRole('figure', { name: /Seasonal clock/ });
    await user.click(within(card).getByText('How to read this chart'));
    expect(card).toHaveTextContent(/each month appears once/);
  });

  it('3D terrain is stated as unavailable, naming the 2D equivalent, with the year count read from the bundle', () => {
    renderPage('/seasonal');
    const card = screen.getByRole('region', { name: /Seasonal terrain \(3D\): unavailable/ });
    expect(card).toHaveTextContent(/1 year of monthly values: one row/);
    expect(card).toHaveTextContent(/FIG 04 is the 2D equivalent/);
    expect(document.querySelector('canvas')).toBeNull(); // no WebGL surface exists in this build
  });
});

describe('research pipeline on Data & methods', () => {
  it('lists eight ordered steps whose numbers come from the bundle', () => {
    renderPage('/evidence');
    const list = screen.getByRole('list', { name: 'Research pipeline, in order' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(8);
    expect(list).toHaveTextContent('378 published values');
    expect(list).toHaveTextContent('343 values (rates, ranks, shares, changes)');
    expect(list).toHaveTextContent(/36 hold, 4 are documented gaps in the source itself, 0 unexpected failures/);
  });
});


describe('Methodology D01-D09', () => {
  it('has all nine sections, each reachable from the contents list', () => {
    renderPage('/methodology');
    const nav = screen.getByRole('navigation', { name: 'Methodology contents' });
    expect(within(nav).getAllByRole('link')).toHaveLength(9);
    for (const code of ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09']) {
      expect(screen.getByRole('heading', { level: 2, name: new RegExp(`^${code}`) })).toBeInTheDocument();
    }
  });

  it('D01 scopes what cannot be shown to hospital episodes and points to the series that can', () => {
    renderPage('/methodology');
    const text = document.getElementById('d01')?.textContent ?? '';
    expect(text).toMatch(/For hospital episodes it cannot yet show a repeating seasonal pattern/);
    expect(text).toMatch(/emergency admissions series, a different measure, covers several years/);
  });

  it('D02 separates patients from episodes using the loaded totals, and says the official wording is pending', () => {
    renderPage('/methodology');
    const section = document.getElementById('d02');
    expect(section?.textContent).toMatch(/FCEs \(22,627,070\) outnumber FAEs \(18,466,126\)/);
    expect(section?.textContent).toMatch(/episodes, never unique patients/);
    expect(section?.textContent).toMatch(/not quotations/);
    expect(section?.textContent).toMatch(/official wording is pending/);
  });

  it('D05 shows the formula and recomputes the example from the loaded months', async () => {
    const user = userEvent.setup();
    renderPage('/methodology');
    expect(screen.getByRole('math')).toHaveTextContent('Mean daily activity = Monthly activity ÷ Number of calendar days');
    const d05 = document.getElementById('d05');
    if (!d05) throw new Error('no D05');
    const [monthA, monthB] = within(d05).getAllByRole('combobox');
    if (!monthA || !monthB) throw new Error('month selects missing');
    // default pair: lowest by count (February) against lowest per calendar day (August)
    expect(monthA).toHaveDisplayValue('February 2026');
    expect(monthB).toHaveDisplayValue('August 2025');
    expect(d05).toHaveTextContent('1,441,869 ÷ 28 days = 51,495 a day');
    expect(d05).toHaveTextContent('1,478,453 ÷ 31 days = 47,692 a day');
    expect(d05).toHaveTextContent('Month length reverses the order');
    await user.selectOptions(monthB, 'July 2025');
    expect(d05).toHaveTextContent(/31 days/);
    expect(d05).toHaveTextContent('Month length does not change the order for this pair');
  });

  it('D06 draws the one retrieved year and leaves the other lanes empty, never filled in', () => {
    renderPage('/methodology');
    const d06 = document.getElementById('d06');
    expect(within(must(d06)).getAllByText('no data: not estimated')).toHaveLength(2);
    expect(within(must(d06)).getAllByText(/Another year · not retrieved/)).toHaveLength(2);
  });

  it('D07 shows 12 of 36 months and no forecast figure', () => {
    renderPage('/methodology');
    const d07 = document.getElementById('d07');
    const group = within(must(d07)).getByRole('group', { name: /12 of 36 months available/ });
    expect(group.children).toHaveLength(36);
    expect(group.querySelectorAll('[data-have="true"]')).toHaveLength(12);
    expect(d07).toHaveTextContent(/Not ready: 12 of the 36 months required/);
    expect(d07).toHaveTextContent(/For hospital episodes, shown below, nothing has been run/);
  });

  it('D09 names every indicator the build cannot provide', () => {
    renderPage('/methodology');
    const d09 = document.getElementById('d09');
    for (const name of ['Recurring seasonality of hospital episodes', 'Same-month year-on-year change of episodes', 'Forecast of hospital episodes', 'Treatment specialty', 'Regional or provider geography', 'Unique patients']) {
      expect(d09).toHaveTextContent(name);
    }
  });
});
