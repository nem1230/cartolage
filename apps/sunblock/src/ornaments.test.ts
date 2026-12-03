import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { contrastRatio, resolveThemeTokens } from '@cartolage/skeleton';
import type { ShellTheme } from '@cartolage/skeleton';
import { config } from './config';
import {
  PHASE_NUMBERS,
  RECOMMENDATION_ICON_KEYS,
  phaseIcons,
  recommendationIconFor,
  recommendationIcons,
} from './ornaments';
import { PhaseIconView } from './panels/PhaseIcon';
import { RecommendationBadge, RecommendationBadgeView } from './panels/RecommendationBadge';

const THEMES: readonly ShellTheme[] = ['light', 'night'];
const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

describe('Sunblock themed icon data', () => {
  it.each(THEMES)('has six distinct recommendation icons in the %s Theme', (theme) => {
    const icons = RECOMMENDATION_ICON_KEYS.map((k) => recommendationIcons[theme][k]);
    expect(icons).toHaveLength(6);
    expect(new Set(icons).size).toBe(6);
    for (const svg of icons) expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 24 24"/);
  });

  it('uses different icons in the two Themes', () => {
    for (const k of RECOMMENDATION_ICON_KEYS) {
      expect(recommendationIcons.light[k]).not.toBe(recommendationIcons.night[k]);
    }
  });

  it.each(THEMES)('has three distinct phase icons in the %s Theme', (theme) => {
    const icons = PHASE_NUMBERS.map((n) => phaseIcons[theme][n]);
    expect(new Set(icons).size).toBe(3);
  });

  it('draws with currentColor and the single accent variable, with no scripts, ids, or inline styles', () => {
    const all = [
      ...THEMES.flatMap((t) => Object.values(recommendationIcons[t])),
      ...THEMES.flatMap((t) => Object.values(phaseIcons[t])),
    ];
    for (const svg of all) {
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).not.toMatch(/<script|\son\w+=|\sid=|\sstyle=|<title|<text/i);
      const vars = svg.match(/var\(--[\w-]+/g) ?? [];
      expect(new Set(vars).size).toBeLessThanOrEqual(1);
      for (const v of vars) expect(v).toBe('var(--cl-ornament-accent');
    }
  });

  it('falls back to the "Not enough data" icon for an unknown label', () => {
    expect(recommendationIconFor('night', 'something else')).toBe(recommendationIcons.night['Not enough data']);
  });
});

describe('RecommendationBadge themed icons', () => {
  const types = ['Plant trees', 'Rooftop solar', 'Both', 'Built shade', 'Protect canopy', null] as const;
  const labels = [
    'Plant trees',
    'Rooftop solar',
    'Both',
    'Built shade',
    'Protect existing canopy',
    'Not enough data',
  ];

  it.each(THEMES)('renders one hidden icon with the unchanged text label per type in %s', (theme) => {
    const markups = types.map((t) => renderToStaticMarkup(createElement(RecommendationBadgeView, { type: t, theme })));
    markups.forEach((html, i) => {
      expect(html.match(/<svg\b/g)).toHaveLength(1);
      expect(html).toMatch(/<span[^>]*aria-hidden="true"/);
      expect(html).toMatch(/<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
      expect(html).not.toMatch(/tabindex|style=/i);
      expect(html).toContain(`<strong class="sb-rec-badge-label">${labels[i]}</strong>`);
    });
    const icons = markups.map((h) => h.slice(h.indexOf('<svg'), h.indexOf('</svg>')));
    expect(new Set(icons).size).toBe(6);
  });

  it('shows the other Theme\'s icon after a Theme switch, with the same text', () => {
    const light = renderToStaticMarkup(createElement(RecommendationBadgeView, { type: 'Both', theme: 'light' }));
    const night = renderToStaticMarkup(createElement(RecommendationBadgeView, { type: 'Both', theme: 'night' }));
    expect(light).not.toBe(night);
    expect(light.replace(/<span.*<\/span>/, '')).toBe(night.replace(/<span.*<\/span>/, ''));
  });

  it('follows the Shell store Theme (light by default)', () => {
    const html = renderToStaticMarkup(createElement(RecommendationBadge, { type: 'Plant trees' }));
    expect(html).toContain(recommendationIcons.light['Plant trees'].slice(0, 60));
    expect(html).toContain('Plant trees');
  });
});

describe('Phase icons', () => {
  it.each(THEMES)('renders a hidden icon with no text in the %s Theme', (theme) => {
    for (const n of PHASE_NUMBERS) {
      const html = renderToStaticMarkup(createElement(PhaseIconView, { phase: n, theme }));
      expect(html).toMatch(/aria-hidden="true"/);
      expect(html).toMatch(/<svg[^>]*focusable="false"/);
      expect(html.replace(/<[^>]*>/g, '')).toBe('');
    }
  });

  it('keeps the "Phase N" text in the shortlist headers', () => {
    const src = readFileSync(new URL('./panels/ShortlistPanel.tsx', import.meta.url), 'utf8');
    for (const n of [1, 2, 3]) expect(src).toContain(`label: 'Phase ${n}'`);
    expect(src).toMatch(/<PhaseIcon[^>]*\/>\s*\{props\.label\}/);
  });
});

describe('Score_Receipt themed bar shapes', () => {
  const rule = (selector: string): string => {
    const start = css.indexOf(selector);
    expect(start).toBeGreaterThan(-1);
    return css.slice(start, css.indexOf('}', start));
  };

  it('shapes segments per Theme with clip-path only', () => {
    expect(rule(".cl-shell[data-theme='night'] .sb-receipt-seg {")).toContain('clip-path');
    expect(rule(".cl-shell[data-theme='light'] .sb-receipt-seg {")).toContain('clip-path');
    expect(rule(".cl-shell[data-theme='light'] .sb-receipt-seg:nth-child(even)")).toContain('clip-path');
    for (const sel of [
      ".cl-shell[data-theme='night'] .sb-receipt-seg {",
      ".cl-shell[data-theme='light'] .sb-receipt-seg {",
    ]) {
      expect(rule(sel)).not.toMatch(/\b(width|background|order|display|flex)\s*:/);
    }
  });

  it('still colors segments from the categorical tokens', () => {
    for (let i = 0; i < 8; i += 1) {
      expect(css).toContain(`.sb-receipt-color-${i} { background: var(--cl-categorical-${i}); }`);
    }
  });

  it('leaves the segment width as the only inline style in TractCard markup', () => {
    const src = readFileSync(new URL('./panels/TractCard.tsx', import.meta.url), 'utf8');
    expect(src).toContain('style={{ width: percent(seg.widthFraction) }}');
    expect(src.match(/style=\{\{/g)).toHaveLength(3);
  });
});

describe('Icon stroke contrast', () => {
  it.each(THEMES)('text and accent strokes reach 3:1 against surface and bg in %s', (theme) => {
    const { color } = resolveThemeTokens(theme, config);
    for (const stroke of [color.text, color.accent]) {
      for (const ground of [color.surface, color.bg]) {
        expect(contrastRatio(stroke, ground)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('colors the icons from text and accent tokens only', () => {
    const start = css.indexOf('.sb-icon {');
    const block = css.slice(start, css.indexOf('}', start));
    expect(block).toContain('color: var(--cl-color-text)');
    expect(block).toContain('--cl-ornament-accent: var(--cl-color-accent)');
  });
});
