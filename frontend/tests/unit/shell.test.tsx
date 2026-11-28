import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../../src/app/App';
import { DataStateProvider } from '../../src/app/data-context';
import { DataModeProvider } from '../../src/app/data-mode-context';
import { ThemeProvider } from '../../src/app/theme-context';
import { VIEWS } from '../../src/app/views';
import { MODES, type DataModeState } from '../../src/data/dataMode';

function renderApp(path = '/', mode: DataModeState = 'none') {
  return render(
    <ThemeProvider>
      <DataStateProvider initialState={{ status: 'loading' }}>
        <DataModeProvider mode={mode}>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </DataModeProvider>
      </DataStateProvider>
    </ThemeProvider>,
  );
}

describe('landmarks and skip link', () => {
  it('exposes banner, primary nav, breadcrumb, main and contentinfo', () => {
    renderApp();
    const banner = screen.getAllByRole('banner').at(0);
    if (!banner) throw new Error('no banner landmark rendered');
    expect(within(banner).getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  it('has a skip link that moves focus to the main landmark and stays on the view', async () => {
    const user = userEvent.setup();
    renderApp('/pathways');
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip, 'a bare #main would replace a hash route').toHaveAttribute('href', '/pathways');
    await user.click(skip);
    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main');
    expect(main).toHaveFocus();
    expect(document.title).toBe('Admission pathways · Wardline');
  });

  it('shows the educational disclaimer and OGL attribution on every page', () => {
    renderApp('/pathways');
    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent('not clinical software');
    expect(footer).toHaveTextContent('counts are episodes or admissions, not unique patients');
    expect(within(footer).getByRole('link', { name: /Open Government Licence v3\.0/ })).toBeInTheDocument();
  });
});

describe.each(VIEWS)('view $id', (view) => {
  it('renders its headline, sets the document title and marks exactly one nav item current', () => {
    renderApp(view.path);
    expect(screen.getByRole('heading', { level: 1, name: view.title })).toBeInTheDocument();
    expect(document.title).toBe(`${view.navLabel} · Wardline`);
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    const current = within(nav).getAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(view.navLabel);
  });

  it('shows measure, period/source scope and the data-status chip', () => {
    renderApp(view.path);
    const scope = screen.getByRole('complementary', { name: 'Scope and source' });
    for (const item of view.scope) expect(within(scope).getByText(item.term)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(MODES.none.label);
  });

  it('with no dataset loaded shows no counts anywhere: nothing is dressed up as a result', () => {
    renderApp(view.path);
    const text = document.body.textContent;
    expect(text).not.toMatch(/\d{1,3}(,\d{3})+/);
    expect(text).not.toMatch(/\d{5,}/);
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });
});

describe('navigation behaviour', () => {
  it('does not steal focus on first paint', () => {
    renderApp('/seasonal');
    expect(document.body).toHaveFocus();
  });

  it('moves focus to the new page headline after navigating, and updates the title', async () => {
    const user = userEvent.setup();
    renderApp('/');
    await user.click(screen.getByRole('link', { name: /Seasonal atlas/ }));
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Seasonal atlas.' });
    await waitFor(() => {
      expect(h1).toHaveFocus();
    });
    expect(document.title).toBe('Seasonal atlas · Wardline');
  });

  it('renders a real not-found page for unknown paths, with no nav item marked current', () => {
    renderApp('/nope');
    expect(screen.getByRole('heading', { level: 1, name: 'That page is not part of Wardline.' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(nav).queryAllByRole('link').filter((l) => l.getAttribute('aria-current') === 'page')).toHaveLength(0);
    expect(document.title).toBe('Page not found · Wardline');
  });
});

describe('collapsible menu (<= 1024px)', () => {
  it('toggles aria-expanded, closes on Escape and returns focus to the button', async () => {
    const user = userEvent.setup();
    renderApp('/');
    const button = screen.getByRole('button', { name: 'Menu' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('aria-controls', 'primary-nav');

    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    await user.keyboard('{Escape}');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('closes after choosing a destination', async () => {
    const user = userEvent.setup();
    renderApp('/');
    const button = screen.getByRole('button', { name: 'Menu' });
    await user.click(button);
    await user.click(screen.getByRole('link', { name: /Patient trends/ }));
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('dataset status is never ambiguous', () => {
  const cases: [DataModeState, boolean][] = [
    ['none', false],
    ['official_final', false],
    ['official_provisional', true],
    ['user_imported', true],
    ['fixture', true],
  ];

  it.each(cases)('mode %s: chip shows its label; page banner present = %s', (mode, banner) => {
    renderApp('/', mode);
    expect(screen.getByRole('status')).toHaveTextContent(MODES[mode].label);
    expect(screen.queryByRole('note', { name: 'Dataset notice' }) !== null).toBe(banner);
  });

  it('labels fixtures as synthetic and not NHS observations', () => {
    renderApp('/', 'fixture');
    const banner = screen.getByRole('note', { name: 'Dataset notice' });
    expect(banner).toHaveTextContent(/synthetic/i);
    expect(banner).toHaveTextContent(/not NHS observations/i);
  });

  it('labels the scope "Planned" only while no verified bundle is loaded, and shows no figures meanwhile', () => {
    const { unmount } = renderApp('/evidence', 'none');
    expect(screen.getByText('Planned scope')).toBeInTheDocument();
    expect(screen.getByText(/Loading verified data/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d{1,3}(,\d{3})+/);
    unmount();
    renderApp('/evidence', 'official_final');
    expect(screen.getByText('Scope')).toBeInTheDocument();
  });
});