/**
 * Theme identifiers and preference storage. Only the theme name is ever stored (docs/ARCHITECTURE.md: preferences only).
 *
 * Amendment 02: Editorial Industrial is the primary theme and the default for a fresh install or a new user.
 * A theme the user explicitly chose is stored under THEME_STORAGE_KEY and always wins: this module never
 * writes the default, so someone who picked Botanical Sage under the previous default keeps it.
 */

export const THEMES = [
  { id: 'editorial', label: 'Editorial', name: 'Editorial Industrial', preview: { canvas: '#efebe0', accent: '#f2662b' } },
  { id: 'sage', label: 'Sage', name: 'Botanical Sage', preview: { canvas: '#f4f3ec', accent: '#176c55' } },
  { id: 'night', label: 'Midnight', name: 'Midnight Lab', preview: { canvas: '#141d1d', accent: '#9bd0ab' } },
  { id: 'blue', label: 'Clinical', name: 'Clinical Blue', preview: { canvas: '#eef2f5', accent: '#276b94' } },
] as const;

export type ThemeId = (typeof THEMES)[number]['id'];

export const DEFAULT_THEME: ThemeId = 'editorial';
export const THEME_STORAGE_KEY = 'wardline.theme';

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

function defaultStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // storage blocked (privacy mode, sandboxed frame)
  }
}

/** Saved theme, or the default when nothing valid is stored or storage is unavailable. Never throws. */
export function readStoredTheme(storage: ReadableStorage | undefined = defaultStorage()): ThemeId {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return isThemeId(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Persists an explicit user choice. Returns false (never throws) if storage refuses the write. */
export function writeStoredTheme(theme: ThemeId, storage: WritableStorage | undefined = defaultStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(THEME_STORAGE_KEY, theme);
    return true;
  } catch {
    return false;
  }
}
