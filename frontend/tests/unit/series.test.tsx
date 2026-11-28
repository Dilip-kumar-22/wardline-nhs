/** The second bundle (ADR-020): fail-closed loading, and the two pages that show it, on the real generated files. */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { webcrypto } from 'node:crypto';
import { MemoryRouter } from 'react-router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { DataProvider } from '../../src/app/data-context';
import { SeriesProvider, type SeriesState } from '../../src/app/series-context';
import { ThemeProvider } from '../../src/app/theme-context';
import { BundleError } from '../../src/data/bundle';
import type { Dataset } from '../../src/data/dataset';
import { parseSeries, type SeriesBundle } from '../../src/data/series';
import { findings } from '../../src/features/emergency/model';
import { forecastSummary, holdoutPath, splitMonths } from '../../src/features/forecast/model';
import { loadRealDataset, rawFile } from '../helpers/bundle';
import { loadRealSeries, readSeriesRaw, tamperedSeries } from '../helpers/series';

let hes: Dataset;
let series: SeriesBundle;
beforeAll(async () => {
  vi.stubGlobal('crypto', webcrypto);
  hes = await loadRealDataset();
  series = await loadRealSeries();
});

function renderPage(path: string, state: SeriesState = { status: 'ready', series }) {
  return render(
    <ThemeProvider>
      <DataProvider initialState={{ status: 'ready', dataset: hes }}>
        <SeriesProvider initialState={state}>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </SeriesProvider>
      </DataProvider>
    </ThemeProvider>,
  );
}

async function expectRejects(raw: { manifest: ArrayBuffer; files: Record<string, ArrayBuffer> }, kind: BundleError['kind'], message: RegExp) {
  const error: unknown = await parseSeries(raw.manifest, raw.files).then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(BundleError);
  expect((error as BundleError).kind).toBe(kind);
  expect((error as BundleError).message).toMatch(message);
}

describe('second bundle loading', () => {
  it('reads the real files with the published totals', () => {
    expect(series.manifest.coverage).toMatchObject({ from: '2015-06', to: '2026-10', months: 137 });
    const oct = series.observations.find((o) => o.measure === 'EA_TOTAL' && o.period === '2026-10');
    expect(oct?.value).toBe(556_247);
    expect(series.manifest.source.sha256).toMatch(/^87F27F8A/);
  });

  it('rejects a file that does not match its hash', async () => {
    const raw = readSeriesRaw();
    const bytes = new Uint8Array(rawFile(raw.files, 'analysis.json')).slice();
    bytes[bytes.length - 2] = 0x20;
    await expectRejects({ manifest: raw.manifest, files: { ...raw.files, 'analysis.json': bytes.buffer } }, 'integrity', /SHA-256/);
  });

  it('rejects an analysis that quotes a different number than the observations', async () => {
    await expectRejects(
      await tamperedSeries((b) => {
        const row = b['analysis.json'].matrix[0] as { count: number };
        row.count += 1;
      }),
      'integrity',
      /differently from the observations/,
    );
  });

  it('rejects a forecast whose actual differs from the observations', async () => {
    await expectRejects(
      await tamperedSeries((b) => {
        const row = b['forecast.json'].forecasts[0] as { actual: number };
        row.actual += 10;
      }),
      'integrity',
      /forecast actual/,
    );
  });

  it('rejects unknown fields, a missing source month and a failed check', async () => {
    await expectRejects(
      await tamperedSeries((b) => {
        (b['observations.json'].rows[0] as Record<string, unknown>).extra = 1;
      }),
      'schema',
      /observations\.json/,
    );
    await expectRejects(
      await tamperedSeries((b) => {
        b['observations.json'].rows = b['observations.json'].rows.filter((r) => !(r.measure === 'EA_TOTAL' && r.period === '2018-05'));
      }),
      'integrity',
      /number of months/,
    );
    await expectRejects(
      await tamperedSeries((b) => {
        (b['validation.json'].assertions[0] as Record<string, unknown>).status = 'fails';
      }),
      'unverified',
      /failed check/,
    );
  });
});

describe('selectors', () => {
  it('reads the recurring months from the profile the pipeline computed', () => {
    const f = findings(series.analysis);
    expect(f.years).toBe(7);
    expect(f.always).toEqual({ above: [11], below: [8] });
    expect(f.lowestMonth).toEqual({ month: 8, count: 6 });
  });

  it('summarises the holdout honestly: the chosen model did not beat seasonal naive', () => {
    const s = forecastSummary(series.forecast);
    expect(series.forecast.selected).toBe('M5');
    expect(s.holdoutMonths).toBe(12);
    expect(s.selectedBeatsSeasonalNaive).toBe(false);
    expect(s.selectedMae).toBeGreaterThan(s.seasonalNaiveMae);
  });

  it('splits the months into four consecutive spans', () => {
    const parts = splitMonths(series);
    expect(parts.map((p) => [p.id, p.from, p.to, p.months])).toEqual([
      ['history', '2015-06', '2022-10', 89],
      ['development', '2022-11', '2025-10', 36],
      ['holdout', '2025-11', '2026-10', 12],
      ['forward', '2026-11', '2027-01', 3],
    ]);
  });

  it('gives one holdout point per origin for each horizon', () => {
    for (const h of [1, 2, 3]) expect(holdoutPath(series.forecast, h)).toHaveLength(10);
  });
});

describe('Emergency demand page', () => {
  it('marks every figure as the second series and states the measure difference', () => {
    renderPage('/emergency');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Emergency demand.');
    expect(screen.getByRole('status')).toHaveTextContent('Official · monthly A&E series');
    const text = document.body.textContent;
    expect(text).toMatch(/not the finished admission episodes/);
    expect(text).not.toMatch(/NaN|undefined|\[object Object\]|Infinity/);
    expect(screen.queryByText('Official · annual release')).not.toBeInTheDocument();
    expect(text).toContain('556,247');
    expect(text).toMatch(/November ran above the moving-average trend every time/);
    expect(text).toMatch(/August ran below it every time/);
  });

  it('switches the month profile to include the disrupted years', async () => {
    renderPage('/emergency');
    await userEvent.click(screen.getByRole('radio', { name: 'All complete years' }));
    expect(document.body.textContent).toMatch(/Month profile over all 10 complete years/);
  });

  it('shows an explicit loading state with no numbers before the series is verified', () => {
    renderPage('/emergency', { status: 'loading' });
    expect(document.body.textContent).toMatch(/Each file is hash-checked/);
    expect(document.body.textContent).not.toContain('556,247');
  });

  it('explains a failed bundle and shows nothing else', () => {
    renderPage('/emergency', { status: 'error', error: new BundleError('integrity', 'analysis.json failed its SHA-256 check') });
    expect(screen.getByRole('alert')).toHaveTextContent('failed its SHA-256 check');
    expect(document.body.textContent).not.toContain('556,247');
  });
});

describe('Forecast lab with the evaluated series', () => {
  it('leads with the honest verdict and keeps the HES series unavailable', () => {
    renderPage('/forecast');
    const verdict = screen.getByRole('region', { name: 'What the test showed' });
    expect(within(verdict).getByText(/did not beat the seasonal naive baseline/)).toBeInTheDocument();
    expect(within(verdict).getByText(/19 of 30 holdout values/)).toBeInTheDocument();
    expect(screen.getByText('Forecast unavailable for hospital episodes: the readiness check has not passed.')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NaN|undefined|\[object Object\]|Infinity/);
  });

  it('lists every candidate, including those that lose to the baselines', () => {
    renderPage('/forecast');
    for (const c of series.forecast.candidates) expect(screen.getAllByText(new RegExp(c.id)).length).toBeGreaterThan(0);
    expect(screen.getByText('selected')).toBeInTheDocument();
  });

  it('labels forward values as model extrapolations, never as NHS forecasts', () => {
    renderPage('/forecast');
    expect(document.body.textContent).toMatch(/model extrapolations from this file, not NHS forecasts/);
    const table = screen.getByRole('region', { name: 'Forward values table' });
    expect(within(table).getByText('Nov 2026')).toBeInTheDocument();
  });
});

describe('other views once the second series is loaded', () => {
  it('lists the series in the source register with its fingerprint and checks', () => {
    renderPage('/evidence');
    const section = screen.getByRole('region', { name: 'Second series: monthly emergency admissions' });
    expect(within(section).getByText(series.manifest.source.sha256)).toBeInTheDocument();
    expect(section.textContent).toMatch(/Type 1 \+ 2 \+ 3\/4 equals the published total/);
  });

  it('methodology says what has been run, and for which measure', () => {
    renderPage('/methodology');
    const d07 = document.getElementById('d07');
    expect(d07).toHaveTextContent(/Ridge regression was chosen on development months and did not beat the seasonal naive baseline/);
    expect(document.getElementById('d06')).toHaveTextContent(/Emergency admissions, a different measure/);
  });

  it('presentation: the AI slide shows the real evaluation and keeps HES unforecast', () => {
    renderPage('/present?route=10&slide=12');
    const slide = screen.getByLabelText('Slide content');
    expect(slide.textContent).toMatch(/did not beat the seasonal naive baseline/);
    expect(slide.textContent).toMatch(/19 of 30 holdout values/);
    expect(slide.textContent).toMatch(/Hospital episodes are still not forecast: 12 of 36 months/);
  });

  it('presentation: the findings slide labels the series finding as not HES', () => {
    renderPage('/present?route=10&slide=13');
    expect(screen.getByLabelText('Slide content').textContent).toMatch(/summer ran below the trend in 8 of 8 summers and autumn above it in 7 of 7/);
  });

  it('presentation: the 5-minute route reaches the evaluated-model slide', () => {
    renderPage('/present?route=5&slide=9');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Explainable AI methodology');
  });
});
