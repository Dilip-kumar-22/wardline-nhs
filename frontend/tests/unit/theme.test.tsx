import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ThemeProvider } from '../../src/app/theme-context';
import { ThemeSwitcher } from '../../src/components/ThemeSwitcher';
import { DEFAULT_THEME, THEME_STORAGE_KEY, THEMES, isThemeId, readStoredTheme, writeStoredTheme } from '../../src/lib/theme';

const throwing = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('quota');
  },
};

describe('theme preference storage', () => {
  it('defaults to Editorial Industrial (Amendment 02 supersedes the G1 Sage default)', () => {
    expect(DEFAULT_THEME).toBe('editorial');
    expect(readStoredTheme({ getItem: () => null })).toBe('editorial');
  });

  it('preserves a theme the user explicitly chose, including Sage from before the default changed', () => {
    expect(readStoredTheme({ getItem: () => 'sage' })).toBe('sage');
    expect(readStoredTheme({ getItem: () => 'night' })).toBe('night');
    expect(readStoredTheme({ getItem: () => 'blue' })).toBe('blue');
  });

  it('ignores anything that is not a known theme id', () => {
    for (const bad of ['', 'dark', 'SAGE', '{"theme":"night"}', '<script>']) {
      expect(readStoredTheme({ getItem: () => bad })).toBe('editorial');
    }
    expect(isThemeId(undefined)).toBe(false);
  });

  it('never throws when storage is blocked', () => {
    expect(readStoredTheme(throwing)).toBe('editorial');
    expect(writeStoredTheme('night', throwing)).toBe(false);
  });

  it('stores only the theme name', () => {
    const calls: [string, string][] = [];
    const ok = writeStoredTheme('blue', { setItem: (k, v) => calls.push([k, v]) });
    expect(ok).toBe(true);
    expect(calls).toEqual([[THEME_STORAGE_KEY, 'blue']]);
  });
});

describe('<ThemeSwitcher />', () => {
  it('is a radio group with the four full theme names', () => {
    render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>,
    );
    expect(screen.getByRole('group', { name: 'Colour theme' })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(THEMES.map((t) => t.name));
    expect(screen.getByRole('radio', { name: 'Editorial Industrial' })).toBeChecked();
  });

  it('applies the theme to <html>, persists the name only, and survives a reload', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>,
    );
    await user.click(screen.getByRole('radio', { name: 'Midnight Lab' }));
    expect(document.documentElement.dataset.theme).toBe('night');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('night');

    unmount();
    document.documentElement.setAttribute('data-theme', 'sage');
    render(
      <ThemeProvider>
        <ThemeSwitcher />
      </ThemeProvider>,
    );
    expect(screen.getByRole('radio', { name: 'Midnight Lab' })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('night');
  });
});
