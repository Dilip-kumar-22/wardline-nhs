import { useTheme } from '../app/theme-context';
import { THEMES, isThemeId } from '../lib/theme';

/**
 * Native radio group (arrow keys, one tab stop, correct semantics for free) styled as three chips.
 * Each carries its full theme name as its accessible name; the short label may be visually hidden on narrow screens.
 */
export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <fieldset className="wl-themes">
      <legend className="sr-only">Colour theme</legend>
      {THEMES.map((t) => (
        <label key={t.id} className="wl-theme">
          <input
            type="radio"
            name="wardline-theme"
            value={t.id}
            checked={theme === t.id}
            onChange={(e) => {
              if (isThemeId(e.target.value)) setTheme(e.target.value);
            }}
            aria-label={t.name}
          />
          <span className="wl-theme__chip">
            <span
              className="wl-theme__dot"
              aria-hidden="true"
              style={{ background: `linear-gradient(135deg, ${t.preview.canvas} 0 50%, ${t.preview.accent} 50% 100%)` }}
            />
            <span className="wl-theme__label" aria-hidden="true">
              {t.label}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
