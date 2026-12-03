import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, resolveThemeTokens } from '@cartolage/skeleton';
import type { ShellTheme } from '@cartolage/skeleton';
import { config } from './config';

/**
 * ui-polish task 17.5 (Req 25.7, 25.9): lantern frame (night) and planter frame (light) around the
 * City_Summary tiles. Plain CSS only; numbers, labels, and markup are unchanged.
 */

const THEMES: readonly ShellTheme[] = ['light', 'night'];
const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = read('./index.css');

function frameRule(theme: ShellTheme): string {
  const selector = `.cl-shell[data-theme='${theme}'] .sb-city-summary-tile {`;
  const start = css.indexOf(selector);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

function px(rule: string, prop: string): number {
  const m = rule.match(new RegExp(`${prop}:\\s*(\\d+)px`));
  expect(m, prop).not.toBeNull();
  return Number(m?.[1]);
}

describe('City_Summary themed frames', () => {
  it('scopes one frame rule to each Theme and none to the unscoped tile', () => {
    for (const theme of THEMES) expect(frameRule(theme)).toContain('border');
    const unscoped = css.slice(css.indexOf('.sb-city-summary-tile {'));
    expect(unscoped.slice(0, unscoped.indexOf('}'))).not.toContain('textMuted');
  });

  it.each(THEMES)('uses tokens only, with no hex colors, in the %s frame', (theme) => {
    const rule = frameRule(theme);
    expect(rule).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(rule).not.toMatch(/\b(rgb|hsl)a?\(/i);
    expect(rule).toContain('var(--cl-color-textMuted)');
    expect(rule).toContain('var(--cl-radius-');
  });

  it.each(THEMES)('draws the %s frame with borders, radii, and shadows only', (theme) => {
    expect(frameRule(theme)).not.toMatch(/clip-path|mask|content\s*:|url\(|background-image|<svg|animation|transition/);
  });

  it('puts the thick edge on top at night (lantern) and on the bottom in light (planter)', () => {
    const night = frameRule('night');
    const light = frameRule('light');
    expect(night).toMatch(/border-top-width:/);
    expect(night).not.toMatch(/border-bottom-width:/);
    expect(light).toMatch(/border-bottom-width:/);
    expect(light).not.toMatch(/border-top-width:/);
    expect(px(night, 'border-top-width')).toBeGreaterThan(px(night, 'border'));
    expect(px(light, 'border-bottom-width')).toBeGreaterThan(px(light, 'border'));
  });

  it('uses different radii and shadows in the two Themes', () => {
    const radius = (r: string): string => r.match(/border-radius:[^;]+;/)?.[0] ?? '';
    expect(radius(frameRule('night'))).not.toBe('');
    expect(radius(frameRule('night'))).not.toBe(radius(frameRule('light')));
    const shadow = (r: string): string => r.match(/box-shadow:[^;]+;/)?.[0] ?? '';
    expect(shadow(frameRule('night'))).not.toBe(shadow(frameRule('light')));
  });

  it('rounds the cap at night and the base in light', () => {
    expect(frameRule('night')).toMatch(/border-radius:\s*var\(--cl-radius-lg\) var\(--cl-radius-lg\) var\(--cl-radius-sm\) var\(--cl-radius-sm\)/);
    expect(frameRule('light')).toMatch(/border-radius:\s*var\(--cl-radius-sm\) var\(--cl-radius-sm\) var\(--cl-radius-lg\) var\(--cl-radius-lg\)/);
  });

  it.each(THEMES)('keeps the %s frame stroke at 3:1 or better against surface and bg', (theme) => {
    const { color } = resolveThemeTokens(theme, config);
    for (const ground of [color.surface, color.bg]) {
      expect(contrastRatio(color.textMuted, ground)).toBeGreaterThanOrEqual(3);
    }
  });

  it('leaves the City_Summary source free of ornaments and new text', () => {
    const source = read('./panels/CitySummaryPanel.tsx');
    expect(source).not.toMatch(/Ornament|<svg|lantern|planter|frame/i);
    // The only literal text is the empty-state sentence that existed before the frames.
    const jsxText = [...source.matchAll(/<p [^>]*>\s*([^<{]+?)\s*<\/p>/g)].map((m) => m[1]);
    expect(jsxText).toEqual(['No tracts are scored yet.']);
    expect(source.match(/<span /g)).toHaveLength(3);
  });
});
