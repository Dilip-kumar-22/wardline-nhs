// @vitest-environment node
/**
 * WCAG contrast of every token pair actually used (docs/TESTING.md: "test every token pair used"), parsed straight from
 * src/styles/tokens.css so a future token edit cannot silently break accessibility. Covers all four themes.
 *
 * Amendment 02: the Editorial Industrial identity colours are locked EXACTLY, and the audit's finding that
 * orange on cream is only 2.63:1 is encoded as a guard: orange is never a text colour.
 *
 * Documented exemptions (decorative, asserted below to really be sub-3:1 so they are never used for controls):
 * --border, --chart-track, --panel-grid, --rule.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../../src/lib/theme';

type Palette = Record<string, string>;
const stylesDir = new URL('../../src/styles/', import.meta.url);
const css = readFileSync(new URL('tokens.css', stylesDir), 'utf8');

function paletteFor(theme: string): Palette {
  const block = new RegExp(`\\[data-theme='${theme}'\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1];
  if (!block) throw new Error(`tokens.css has no block for theme "${theme}"`);
  const palette: Palette = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    if (m[1] && m[2]) palette[m[1]] = m[2].toLowerCase();
  }
  return palette;
}

/** A token that must exist: a missing one is a test failure, never a silent `undefined`. */
function tok(p: Palette, name: string): string {
  const v = p[name];
  if (v === undefined) throw new Error(`token --${name} is missing from tokens.css`);
  return v;
}

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => 0.2126 * lin(channel(hex, 0)) + 0.7152 * lin(channel(hex, 1)) + 0.0722 * lin(channel(hex, 2));
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
/** CSS color-mix(in srgb, fg pct%, bg): per-channel blend in gamma space. */
function mix(fg: string, bg: string, pct: number): string {
  const c = (i: number) => Math.round(channel(fg, i) * pct + channel(bg, i) * (1 - pct));
  return `#${[0, 1, 2].map((i) => c(i).toString(16).padStart(2, '0')).join('')}`;
}

/** Locked identity values. If one changes, that is a deliberate design-spec deviation (ADR needed). */
const LOCKED: Record<string, Palette> = {
  // Amendment 02 (user-supplied): Charcoal #1E2622, Cream #EFEBE0, Orange #F2662B, Muted grey #4F5A53
  editorial: { canvas: '#EFEBE0', ink: '#1E2622', accent: '#F2662B', 'ink-muted': '#4F5A53', secondary: '#4F5A53', nav: '#1E2622', panel: '#1E2622', 'nav-ink': '#EFEBE0' },
  // docs/TESTING.md starting tokens, verbatim
  sage: { canvas: '#F4F3EC', surface: '#FFFEFA', ink: '#203C35', 'ink-muted': '#52665B', border: '#DEDFD5', accent: '#176C55', 'on-accent': '#FFFFFF', 'accent-surface': '#E0EADE', secondary: '#A26028', nav: '#173C34', 'nav-ink': '#E4EEE8', 'chart-track': '#E9E9E1', 'danger-ink': '#9B3733' },
  night: { canvas: '#141D1D', surface: '#1C2928', ink: '#E2E9DF', 'ink-muted': '#A0B2A8', border: '#354441', accent: '#9BD0AB', 'on-accent': '#14251C', 'accent-surface': '#2D4540', secondary: '#E6AC6C', nav: '#101817', 'nav-ink': '#E3ECE7', 'chart-track': '#354441', 'danger-ink': '#F4A6A0' },
  blue: { canvas: '#EEF2F5', surface: '#FFFFFF', ink: '#233E54', 'ink-muted': '#506B7F', border: '#D5DFE6', accent: '#276B94', 'on-accent': '#FFFFFF', 'accent-surface': '#E2EDF5', secondary: '#945D2C', nav: '#1B374D', 'nav-ink': '#E6EFF7', 'chart-track': '#E5EAF0', 'danger-ink': '#9B3733' },
};

type Pair = readonly [use: string, fg: string, bg: string, min: number];
const TEXT = 4.5;
const NON_TEXT = 3;
const PAIRS: readonly Pair[] = [
  // text on the light/dark canvas and panels
  ['body text', 'ink', 'canvas', TEXT],
  ['body text on surface', 'ink', 'surface', TEXT],
  ['muted text', 'ink-muted', 'canvas', TEXT],
  ['muted text on surface', 'ink-muted', 'surface', TEXT],
  ['muted text on accent-surface', 'ink-muted', 'accent-surface', TEXT],
  ['link / accent text on canvas', 'accent-ink', 'canvas', TEXT],
  ['link / accent text on surface', 'accent-ink', 'surface', TEXT],
  ['official chip text', 'accent-ink', 'accent-surface', TEXT],
  ['button / period-stamp label on accent fill', 'on-accent', 'accent', TEXT],
  ['caution text on canvas', 'caution-ink', 'canvas', TEXT],
  ['caution text on surface', 'caution-ink', 'surface', TEXT],
  ['secondary used as text on canvas', 'secondary-ink', 'canvas', TEXT],
  ['secondary used as text on surface', 'secondary-ink', 'surface', TEXT],
  ['danger text on canvas', 'danger-ink', 'canvas', TEXT],
  ['danger text on surface', 'danger-ink', 'surface', TEXT],
  // dark regions: rail and chart panels
  ['nav label', 'nav-ink', 'nav', TEXT],
  ['nav secondary text', 'nav-ink-muted', 'nav', TEXT],
  ['chart panel text', 'panel-ink', 'panel', TEXT],
  ['chart panel secondary text (axis labels)', 'panel-muted', 'panel', TEXT],
  // non-text: controls, focus, marks
  ['nav marker (graphic)', 'nav-accent', 'nav', NON_TEXT],
  ['control outline vs surface', 'border-strong', 'surface', NON_TEXT],
  ['control outline vs canvas', 'border-strong', 'canvas', NON_TEXT],
  ['control outline vs accent-surface', 'border-strong', 'accent-surface', NON_TEXT],
  ['focus ring vs canvas', 'focus', 'canvas', NON_TEXT],
  ['focus ring vs surface', 'focus', 'surface', NON_TEXT],
  ['focus ring vs accent-surface', 'focus', 'accent-surface', NON_TEXT],
  ['nav focus ring vs nav', 'nav-focus', 'nav', NON_TEXT],
  ['caution chip border vs canvas', 'caution', 'canvas', NON_TEXT],
  ['primary series (s1) vs surface', 's1', 'surface', NON_TEXT],
  ['primary series (s1) vs canvas', 's1', 'canvas', NON_TEXT],
  ['comparison series (s2) vs surface', 's2', 'surface', NON_TEXT],
  ['highlight mark (hi) vs surface', 'hi', 'surface', NON_TEXT],
  ['highlight mark (hi) vs canvas', 'hi', 'canvas', NON_TEXT],
  ['neutral bar vs chart panel', 'panel-bar', 'panel', NON_TEXT],
  ['highlight mark on chart panel (hi-dark)', 'hi-dark', 'panel', NON_TEXT],
];

describe.each(THEMES.map((t) => t.id))('theme %s', (theme) => {
  const p = paletteFor(theme);

  it('keeps its locked identity / docs/TESTING.md tokens verbatim', () => {
    for (const [name, value] of Object.entries(LOCKED[theme] ?? {})) {
      expect(p[name], `--${name}`).toBe(value.toLowerCase());
    }
  });

  it.each(PAIRS)('%s: --%s on --%s >= %f:1', (_use, fg, bg, min) => {
    expect(contrast(tok(p, fg), tok(p, bg))).toBeGreaterThanOrEqual(min);
  });

  it('text stays readable on the caution banner background (caution 12% over surface)', () => {
    const bg = mix(tok(p, 'caution'), tok(p, 'surface'), 0.12);
    expect(contrast(tok(p, 'ink'), bg)).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(tok(p, 'caution-ink'), bg)).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('nav label stays readable on the active and hover nav backgrounds', () => {
    for (const pct of [0.09, 0.14]) {
      const bg = mix(tok(p, 'nav-ink'), tok(p, 'nav'), pct);
      expect(contrast(tok(p, 'nav-ink'), bg)).toBeGreaterThanOrEqual(TEXT);
      expect(contrast(tok(p, 'nav-ink-muted'), bg)).toBeGreaterThanOrEqual(TEXT);
    }
  });

  it('theme-switcher preview colours match the tokens', () => {
    const t = THEMES.find((x) => x.id === theme);
    expect(t?.preview.canvas).toBe(tok(p, 'canvas'));
    expect(t?.preview.accent).toBe(tok(p, 'accent'));
  });
});

describe('Editorial Industrial: identity colours, honestly constrained', () => {
  const p = paletteFor('editorial');

  it('uses the four approved identity values exactly', () => {
    expect([tok(p, 'ink'), tok(p, 'canvas'), tok(p, 'accent'), tok(p, 'ink-muted')]).toEqual(['#1e2622', '#efebe0', '#f2662b', '#4f5a53']);
  });

  it('records WHY orange is not text on cream: it really is below 3:1', () => {
    expect(contrast(tok(p, 'accent'), tok(p, 'canvas'))).toBeLessThan(NON_TEXT);
    expect(contrast(tok(p, 'accent'), tok(p, 'surface'))).toBeLessThan(NON_TEXT);
  });

  it('orange works where it is allowed: as a fill with charcoal text, and on the charcoal panel', () => {
    expect(contrast(tok(p, 'on-accent'), tok(p, 'accent'))).toBeGreaterThanOrEqual(TEXT);
    expect(contrast(tok(p, 'accent'), tok(p, 'panel'))).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('grey on charcoal is decorative only (2.15:1), so --panel-grid is never text', () => {
    expect(contrast(tok(p, 'panel-grid'), tok(p, 'panel'))).toBeLessThan(NON_TEXT);
  });
});

describe('documented exemptions are honest', () => {
  it('--border and --chart-track are decorative: really below 3:1 on every light theme', () => {
    for (const theme of ['editorial', 'sage', 'blue'] as const) {
      const p = paletteFor(theme);
      expect(contrast(tok(p, 'border'), tok(p, 'canvas')), theme).toBeLessThan(NON_TEXT);
      expect(contrast(tok(p, 'chart-track'), tok(p, 'surface')), theme).toBeLessThan(NON_TEXT);
    }
  });
});

describe('static guard: the accent colour is never a TEXT colour (orange on cream is 2.63:1)', () => {
  const files = readdirSync(stylesDir).filter((f) => f.endsWith('.css') && f !== 'tokens.css');

  it.each(files)('%s never sets color: var(--accent)', (file) => {
    // read through the URL itself: its .pathname keeps %20 for a space, so a checkout under a folder with a space failed here
    const source = readFileSync(new URL(file, stylesDir), 'utf8');
    const offenders = [...source.matchAll(/(^|[;{\s])color:\s*var\(--accent\)/g)].map((m) => m[0].trim());
    expect(offenders).toEqual([]);
  });
});
