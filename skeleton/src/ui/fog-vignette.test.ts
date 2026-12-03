// Night fog vignette (Req 24.12): a CSS-only overlay on the map column. Static scan of shell.css.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseRules, stripComments } from '../testing/static-scan';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, 'shell.css'), 'utf8');
const rules = parseRules(css);

const FOG = ".cl-shell[data-theme='night'] .cl-map-col::after";
const fog = rules.find((r) => r.selectors.includes(FOG));
const zIndexOf = (selector: string): number => {
  const rule = rules.find((r) => r.selectors.includes(selector) && r.decls.has('z-index'));
  return Number(rule?.decls.get('z-index'));
};

describe('night fog vignette', () => {
  it('is scoped to the night theme only, with no rule for light', () => {
    expect(fog).toBeDefined();
    const fogRules = rules.filter((r) => r.selectors.some((s) => s.includes('::after') && s.includes('.cl-map-col')));
    expect(fogRules.every((r) => r.selectors.every((s) => s.includes("[data-theme='night']")))).toBe(true);
  });

  it('ignores the pointer and covers the map column', () => {
    expect(fog?.decls.get('pointer-events')).toBe('none');
    expect(fog?.decls.get('position')).toBe('absolute');
    expect(fog?.decls.get('inset')).toBe('0');
  });

  it('tints only the outer 10% of each edge and leaves the middle transparent', () => {
    const value = fog?.decls.get('background-image') ?? '';
    const gradients = [...value.matchAll(/linear-gradient\(\s*to (left|right|top|bottom)\s*,([^;]*?)\)(?=\s*,\s*linear-gradient|\s*$)/g)];
    expect(gradients.map((g) => g[1]).sort()).toEqual(['bottom', 'left', 'right', 'top']);
    for (const g of gradients) {
      expect(g[2]).toMatch(/,\s*transparent 10%\s*$/);
      const withoutMix = (g[2] ?? '').replace(/color-mix\([^()]*(?:\([^()]*\)[^()]*)*\)/g, 'COLOR');
      const stops = [...withoutMix.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1]));
      expect(Math.max(...stops)).toBe(10);
    }
    // No radial gradient and no solid fill: the center cannot be tinted.
    expect(value).not.toMatch(/radial-gradient/);
    expect(fog?.decls.has('background-color')).toBe(false);
  });

  it('takes its color from the background token with partial alpha, no literals', () => {
    const block = stripComments(css).split(FOG)[1]?.split('}')[0] ?? '';
    expect(block).toContain('var(--cl-color-bg)');
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    const alphas = [...block.matchAll(/var\(--cl-color-bg\)\s+(\d+)%/g)].map((m) => Number(m[1]));
    expect(alphas.length).toBe(4);
    expect(alphas.every((a) => a > 0 && a < 100)).toBe(true);
  });

  it('sits below the cards, legend, tooltip, and map controls', () => {
    const fogZ = Number(fog?.decls.get('z-index'));
    expect(Number.isFinite(fogZ)).toBe(true);
    for (const selector of ['.cl-panels', '.cl-legend-card', '.cl-tooltip']) {
      const z = zIndexOf(selector);
      if (Number.isNaN(z)) continue;
      expect(fogZ, selector).toBeLessThan(z);
    }
    expect(fogZ).toBeLessThan(1); // maplibre controls use z-index 2; cards and sheet use 1.
    expect(fogZ).toBeGreaterThanOrEqual(0);
  });

  it('has no animation or transition, so reduced motion needs nothing', () => {
    const props = [...(fog?.decls.keys() ?? [])];
    expect(props.filter((p) => p.startsWith('animation') || p.startsWith('transition'))).toEqual([]);
  });

  it('adds no inline style and no overlay element to the shell markup', () => {
    const shell = readFileSync(join(here, 'AppShell.tsx'), 'utf8');
    expect(shell).not.toMatch(/cl-fog/);
    expect(shell).toMatch(/data-theme=\{theme\}/);
  });
});
