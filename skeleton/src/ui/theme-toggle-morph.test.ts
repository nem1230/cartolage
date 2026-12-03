// Theme-toggle morph (Req 24.9, 24.13): a CSS-only icon animation keyed by data-theme.
// Static scan of shell.css and ThemeToggle.tsx.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseRules, stripComments } from '../testing/static-scan';
import { lightTokens, nightMapTokens } from './tokens';

const here = dirname(fileURLToPath(import.meta.url));
const css = stripComments(readFileSync(join(here, 'shell.css'), 'utf8'));
const rules = parseRules(css);

const THEMES = ['night', 'light'] as const;
const iconSelector = (theme: string): string => `.cl-shell[data-theme='${theme}'] .cl-theme-toggle-icon`;
const iconRule = (theme: string) =>
  rules.find((r) => r.selectors.includes(iconSelector(theme)) && r.decls.has('animation') && r.decls.get('animation') !== 'none');
const keyframesBody = (name: string): string => {
  const start = css.indexOf(`@keyframes ${name}`);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  return '';
};

describe('theme-toggle morph', () => {
  it.each(THEMES)('has a keyframes animation scoped to data-theme=%s', (theme) => {
    const rule = iconRule(theme);
    expect(rule).toBeDefined();
    const name = /^(cl-toggle-morph-[a-z]+)\b/.exec(rule?.decls.get('animation') ?? '')?.[1] ?? '';
    expect(name).toBe(`cl-toggle-morph-${theme}`);
    expect(keyframesBody(name)).toMatch(/from\s*\{[^}]*\}/);
    expect(keyframesBody(name)).toMatch(/to\s*\{[^}]*\}/);
  });

  it('uses a different animation name per theme so a theme change restarts it', () => {
    const names = THEMES.map((t) => /^(\S+)/.exec(iconRule(t)?.decls.get('animation') ?? '')?.[1]);
    expect(new Set(names).size).toBe(2);
  });

  it.each(THEMES)('takes its duration from the base token only (%s)', (theme) => {
    const value = iconRule(theme)?.decls.get('animation') ?? '';
    expect(value).toContain('var(--cl-motion-base)');
    expect(value).not.toMatch(/(?<![\w-])\d*\.?\d+m?s\b/);
    expect(value).not.toMatch(/\binfinite\b/);
  });

  it('keeps the base token within the 500 ms bound', () => {
    for (const tokens of [lightTokens, nightMapTokens]) {
      expect(Number.parseInt(tokens.motion.base, 10)).toBeLessThanOrEqual(500);
    }
  });

  it.each(THEMES)('uses a "both" fill so removing the animation leaves the end state (%s)', (theme) => {
    expect(iconRule(theme)?.decls.get('animation')).toMatch(/\bboth\b/);
    const to = /to\s*\{([^}]*)\}/.exec(keyframesBody(`cl-toggle-morph-${theme}`))?.[1] ?? '';
    // The end frame is the resting state of the icon.
    expect(to).toMatch(/opacity:\s*1/);
    expect(to).toMatch(/transform:\s*rotate\(0deg\)\s*scale\(1\)/);
  });

  it.each(THEMES)('animates transform and opacity only (%s)', (theme) => {
    const body = keyframesBody(`cl-toggle-morph-${theme}`);
    const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
    expect(props.length).toBeGreaterThan(0);
    expect(props.every((p) => p === 'transform' || p === 'opacity')).toBe(true);
  });

  it('switches the animation off under reduced motion for both themes', () => {
    const blocks = css.split('@media (prefers-reduced-motion: reduce)').slice(1).join('\n');
    for (const theme of THEMES) {
      const re = new RegExp(`${iconSelector(theme).replace(/[.[\]()']/g, '\\$&')}[^{]*\\{[^}]*animation:\\s*none`);
      expect(blocks).toMatch(re);
    }
  });

  it('leaves the toggle button name, text, role, and aria-checked unchanged', () => {
    const src = readFileSync(join(here, 'ThemeToggle.tsx'), 'utf8');
    expect(src).toContain('role="switch"');
    expect(src).toContain('aria-checked={night}');
    expect(src).toContain('aria-label="Night map theme"');
    expect(src).toContain("{night ? 'Night' : 'Light'}");
    expect(src).toContain('<Ornament role="themeToggleIcon" className="cl-theme-toggle-icon" />');
    expect(src).not.toMatch(/\bkey=|style=/);
  });
});
