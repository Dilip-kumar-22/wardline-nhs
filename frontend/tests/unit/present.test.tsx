import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { webcrypto } from 'node:crypto';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App';
import { DataProvider } from '../../src/app/data-context';
import { ThemeProvider } from '../../src/app/theme-context';
import type { Dataset } from '../../src/data/dataset';
import { CHAPTERS, ROUTES, buildCtx, chaptersFor } from '../../src/features/present/chapters';
import { loadRealDataset } from '../helpers/bundle';

let real: Dataset;
beforeAll(async () => {
  vi.stubGlobal('crypto', webcrypto);
  real = await loadRealDataset();
});
afterEach(() => {
  vi.useRealTimers();
});

function present(query = '') {
  return render(
    <ThemeProvider>
      <DataProvider initialState={{ status: 'ready', dataset: real }}>
        <MemoryRouter initialEntries={[`/present${query}`]}>
          <App />
        </MemoryRouter>
      </DataProvider>
    </ThemeProvider>,
  );
}
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

describe('routes and chapters', () => {
  it('has the fifteen chapters of the brief, in order', () => {
    expect(CHAPTERS.map((c) => c.title)).toEqual([
      'Project introduction',
      'Assigned problem statement',
      'Why hospital activity matters',
      'Official NHS data source',
      'Dataset definitions',
      'Data cleaning and validation',
      'Historical activity trends',
      'Monthly and seasonal patterns',
      'Patient demographic findings',
      'Specialty or admission-pathway analysis',
      'Interactive 3D visualization',
      'Explainable AI methodology',
      'Verified research findings',
      'Limitations',
      'Conclusion and future work',
    ]);
  });

  it.each(ROUTES)('the $minutes-minute route adds up to exactly $minutes minutes', (route) => {
    const total = chaptersFor(route.id).reduce((sum, s) => sum + s.seconds, 0);
    expect(total).toBe(route.minutes * 60);
  });

  it('the short routes are nested inside the longer ones, and the long route covers every chapter', () => {
    const ids = (r: '3' | '5' | '10') => chaptersFor(r).map((s) => s.chapter.n);
    expect(ids('10')).toHaveLength(15);
    for (const n of ids('3')) expect(ids('5')).toContain(n);
    for (const n of ids('5')) expect(ids('10')).toContain(n);
  });

  it('every chapter has presenter notes', () => {
    const ctx = buildCtx(real);
    for (const c of CHAPTERS) expect(c.notes(ctx).length).toBeGreaterThanOrEqual(1);
  });
});

describe('navigation', () => {
  it('opens on the standard 5-minute route, first slide, with progress announced', () => {
    present();
    expect(heading()).toBe('Project introduction');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '12');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByRole('radio', { name: '5 min' })).toBeChecked();
  });

  it('Next and Previous move through the route; the ends are disabled', async () => {
    const user = userEvent.setup();
    present('?route=3');
    const prev = screen.getByRole('button', { name: /Previous/ });
    expect(prev).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Next/ }));
    expect(heading()).toBe('Official NHS data source');
    await user.click(prev);
    expect(heading()).toBe('Project introduction');
  });

  it('arrow keys, Space and Home/End navigate', async () => {
    const user = userEvent.setup();
    present('?route=10');
    await user.keyboard('{ArrowRight}');
    expect(heading()).toBe('Assigned problem statement');
    await user.keyboard('{ArrowLeft}');
    expect(heading()).toBe('Project introduction');
    await user.keyboard('{End}');
    expect(heading()).toBe('Conclusion and future work');
    await user.keyboard('{Home}');
    expect(heading()).toBe('Project introduction');
  });

  it('switching route restarts at its first slide', async () => {
    const user = userEvent.setup();
    present('?route=10&slide=9');
    await user.click(screen.getByRole('radio', { name: '3 min' }));
    expect(heading()).toBe('Project introduction');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '6');
  });

  it('keeps the chart keyboard: arrow keys inside an interactive chart do not change the slide', async () => {
    const user = userEvent.setup();
    present('?route=10&slide=8');
    expect(heading()).toBe('Monthly and seasonal patterns');
    const bars = screen.getAllByRole('button', { name: /admissions over \d+ days/ });
    bars[0]?.focus();
    await user.keyboard('{ArrowRight}');
    expect(heading()).toBe('Monthly and seasonal patterns');
    expect(document.activeElement).toBe(bars[1]);
  });
});

describe('controls', () => {
  it('N toggles presenter notes, which state the time for the slide', async () => {
    const user = userEvent.setup();
    present('?route=10&slide=13');
    expect(screen.queryByRole('complementary', { name: 'Presenter notes' })).not.toBeInTheDocument();
    await user.keyboard('n');
    const notes = screen.getByRole('complementary', { name: 'Presenter notes' });
    expect(notes).toHaveTextContent(/about 45 s/);
    await user.click(screen.getByRole('button', { name: 'Notes' }));
    expect(screen.queryByRole('complementary', { name: 'Presenter notes' })).not.toBeInTheDocument();
  });

  it('the Animation button turns slide and chart animation off', async () => {
    const user = userEvent.setup();
    const { container } = present();
    const root = container.querySelector('.wl-pres');
    expect(root).toHaveAttribute('data-motion', 'on');
    await user.click(screen.getByRole('button', { name: /Animation: on/ }));
    expect(root).toHaveAttribute('data-motion', 'off');
  });

  it('Full screen asks the browser for full screen', async () => {
    const user = userEvent.setup();
    const request = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, writable: true, value: request });
    present();
    await user.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(request).toHaveBeenCalledOnce();
    Reflect.deleteProperty(Element.prototype, 'requestFullscreen');
  });

  it('Auto-advance moves on after the slide time, and Pause stops it', async () => {
    vi.useFakeTimers();
    present('?route=3'); // slide 1 is 20 seconds in this route
    fireEvent.click(screen.getByRole('button', { name: 'Auto-advance' })); // fireEvent: user-event's own delays would wait on the faked timers
    await act(async () => {
      await vi.advanceTimersByTimeAsync(19_000);
    });
    expect(heading()).toBe('Project introduction');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_500);
    });
    expect(heading()).toBe('Official NHS data source');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(heading()).toBe('Official NHS data source');
  });
});

describe('slides consume the verified data', () => {
  it('Verified findings are computed from the bundle and cite their source cells', () => {
    present('?route=10&slide=13');
    const text = document.querySelector('.wl-pres__slide')?.textContent ?? '';
    expect(text).toMatch(/18,466,126/);
    expect(text).toMatch(/February 2026.*lowest month \(1,441,869\)/);
    expect(text).toMatch(/August 2025/);
    expect(text).toMatch(/Summary table 1, cell C22/);
  });

  it('the 3D slide says no 3D view exists and why, and draws no canvas', () => {
    present('?route=10&slide=11');
    expect(screen.getByText(/No 3D view is shown, and that is deliberate/)).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/1 year of monthly values: one row/);
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('the AI methodology slide shows the forecast as not run, with 12 of 36 months', () => {
    present('?route=10&slide=12');
    expect(document.body.textContent).toMatch(/Forecast not run: 12 of 36 months available/);
    expect(screen.getByRole('img', { name: '12 of 36 months available' })).toBeInTheDocument();
  });

  it('the limitations slide names what is not shown instead of hiding it', () => {
    present('?route=10&slide=14');
    const slide = screen.getByLabelText('Slide content');
    for (const name of ['Recurring seasonality of hospital episodes', 'Forecast of hospital episodes', 'Treatment specialty', 'Unique patients']) expect(within(slide).getByText(name)).toBeInTheDocument();
  });

  it('every slide of every route renders without a broken value', async () => {
    const user = userEvent.setup();
    present('?route=10');
    for (let i = 0; i < 15; i += 1) {
      expect(document.body.textContent).not.toMatch(/NaN|undefined|\[object Object\]/);
      if (i < 14) await user.keyboard('{ArrowRight}');
    }
    expect(heading()).toBe('Conclusion and future work');
  });
});
