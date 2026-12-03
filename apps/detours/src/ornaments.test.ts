import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { contrastRatio, resolveThemeTokens, useShellStore } from '@cartolage/skeleton';
import type { ShellTheme } from '@cartolage/skeleton';
import { placesLayer } from './config';
import { CATEGORY_KEYS, DAY_NUMBERS, categoryBadgeSvg, conflictIcons, dayHeaderIcons, travelChipIcons } from './ornaments';
import { CategoryIconView, ConflictIconView, DayHeaderIconView, TravelChipIconView } from './panels/DetoursIcons';
import { CategoryKey } from './panels/CategoryKey';
import { THEME_BY_MODE } from './theme-override';

const THEMES: readonly ShellTheme[] = ['light', 'night'];
const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

afterEach(() => useShellStore.getState().setTheme('light'));

describe('Detours themed icon data', () => {
  it.each(THEMES)('has three distinct day header icons in the %s Theme', (theme) => {
    expect(new Set(DAY_NUMBERS.map((n) => dayHeaderIcons[theme][n])).size).toBe(3);
  });

  it('has different travel chip, day header, and conflict icons in the two Themes', () => {
    expect(travelChipIcons.light).not.toBe(travelChipIcons.night);
    expect(conflictIcons.light).not.toBe(conflictIcons.night);
    for (const n of DAY_NUMBERS) expect(dayHeaderIcons.light[n]).not.toBe(dayHeaderIcons.night[n]);
  });

  it.each(THEMES)('has a different silhouette for food and attractions in the %s Theme', (theme) => {
    const shape = (category: 'food' | 'attractions'): string => {
      const svg = categoryBadgeSvg(theme, category, '#123456');
      return /<(?:path|circle|ellipse)[^>]*stroke-width="2"[^>]*>/.exec(svg)?.[0] ?? '';
    };
    expect(shape('food')).not.toBe('');
    expect(shape('food')).not.toBe(shape('attractions'));
  });

  it('draws 24x24 icons with currentColor and at most the one accent variable, with no scripts, ids, or text', () => {
    const all = [
      ...THEMES.flatMap((t) => [travelChipIcons[t], conflictIcons[t], ...DAY_NUMBERS.map((n) => dayHeaderIcons[t][n])]),
    ];
    for (const svg of all) {
      expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).not.toMatch(/<script|\son\w+=|\sid=|\sstyle=|<title|<text/i);
      const vars = svg.match(/var\(--[\w-]+/g) ?? [];
      for (const v of vars) expect(v).toBe('var(--cl-ornament-accent');
    }
  });
});

describe('Detours icon components', () => {
  const views = (theme: ShellTheme): string[] => [
    renderToStaticMarkup(createElement(TravelChipIconView, { theme })),
    renderToStaticMarkup(createElement(ConflictIconView, { theme })),
    ...DAY_NUMBERS.map((day) => renderToStaticMarkup(createElement(DayHeaderIconView, { day, theme }))),
    ...CATEGORY_KEYS.map((category) => renderToStaticMarkup(createElement(CategoryIconView, { category, theme }))),
  ];

  it.each(THEMES)('renders hidden, unfocusable icons with no text in the %s Theme', (theme) => {
    for (const html of views(theme)) {
      expect(html).toMatch(/^<span class="cl-ornament detours-icon[^"]*" aria-hidden="true"/);
      expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
      expect(html).not.toMatch(/tabindex|style=/i);
      expect(html.replace(/<[^>]*>/g, '')).toBe('');
    }
  });

  it('keeps the text next to each icon in the panel sources', () => {
    const row = readFileSync(new URL('./panels/ItineraryRow.tsx', import.meta.url), 'utf8');
    expect(row).toMatch(/<TravelChipIcon \/>\s*\{stop\.travelMinFromPrevious\} min/);
    expect(row).toMatch(/<ConflictIcon \/>\s*Runs past end of day/);
    const panel = readFileSync(new URL('./panels/ItineraryPanel.tsx', import.meta.url), 'utf8');
    expect(panel).toMatch(/<DayHeaderIcon day=\{dayNumber\} \/>\s*\{label\}/);
  });

  it('adds an icon beside each category name and leaves the swatches and names', () => {
    const html = renderToStaticMarkup(createElement(CategoryKey));
    expect(html.match(/<svg\b/g)).toHaveLength(2);
    expect(html).toContain('detours-key-swatch-0');
    expect(html).toContain('detours-key-swatch-1');
    expect(html).toMatch(/<\/svg><\/span>Food<\/li>/);
    expect(html).toMatch(/<\/svg><\/span>Attraction<\/li>/);
  });
});

describe('places layer icons follow the Theme', () => {
  it('returns the active Theme icons whenever the registry reads them', () => {
    const light = placesLayer.icon?.images;
    useShellStore.getState().setTheme('night');
    const night = placesLayer.icon?.images;
    expect(Object.keys(night ?? {}).sort()).toEqual(['0', '1']);
    expect(night?.['0']?.svg).not.toBe(light?.['0']?.svg);
    expect(night?.['1']?.svg).not.toBe(light?.['1']?.svg);
  });

  it.each(THEMES)('keeps the categorical badge fill and a 3:1 outline in the %s Theme', (theme) => {
    useShellStore.getState().setTheme(theme);
    const tokens = resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });
    const images = placesLayer.icon?.images ?? {};
    expect(images['0']?.svg).toContain(`fill="${tokens.categorical[0]}"`);
    expect(images['1']?.svg).toContain(`fill="${tokens.categorical[1]}"`);
    expect(contrastRatio(tokens.color.text, tokens.color.bg)).toBeGreaterThanOrEqual(3);
  });
});

describe('icon stylesheet', () => {
  it('colors icons from the text and accent tokens only', () => {
    const start = css.indexOf('.detours-icon {');
    const block = css.slice(start, css.indexOf('}', start));
    expect(block).toContain('color: var(--cl-color-text)');
    expect(block).toContain('--cl-ornament-accent: var(--cl-color-accent)');
  });

  it.each(THEMES)('has icon strokes at 3:1 against surface and bg in the %s Theme', (theme) => {
    const { color } = resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });
    for (const stroke of [color.text, color.accent]) {
      for (const ground of [color.surface, color.bg]) {
        expect(contrastRatio(stroke, ground)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
