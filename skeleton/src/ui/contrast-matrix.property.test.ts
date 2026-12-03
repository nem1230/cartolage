import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  assertContrastMatrix,
  compositeOver,
  contrastCases,
  contrastFailures,
  CONTRAST_THEMES,
  formatContrastFailure,
  ratioOf,
  TEXT_CONTRAST_MIN,
  type ContrastCase,
  type ThemedTokens,
} from '../testing/contrast-matrix';
import { CARD_SURFACE_ALPHA } from './card-surface';
import { contrastRatio } from './contrast';
import { lightTokens, nightMapTokens } from './tokens';

const SKELETON_LABEL = 'skeleton default';
const skeletonTokens: ThemedTokens = { light: lightTokens, night: nightMapTokens };

describe('Feature: ui-polish, Property 2: Contrast holds for every Theme × token-set × fg × bg', () => {
  const cases = contrastCases(skeletonTokens, SKELETON_LABEL);

  // **Validates: Requirements 3.1, 3.2, 3.5, 3.6**
  it('covers 2 themes x (6 text + 2 focus + 1 notice) pairs', () => {
    expect(cases).toHaveLength(18);
    expect(cases.filter((c) => c.kind === 'text')).toHaveLength(12);
    expect(cases.filter((c) => c.kind === 'focus')).toHaveLength(4);
    expect(cases.filter((c) => c.kind === 'notice')).toHaveLength(2);
  });

  // **Validates: Requirements 3.1, 3.2, 3.5, 3.6**
  it('every sampled pair meets its threshold and reports Theme, set, names, ratio on failure', () => {
    fc.assert(
      fc.property(fc.constantFrom(...cases), (c: ContrastCase) => {
        const ratio = ratioOf(c);
        if (ratio < c.threshold) throw new Error(formatContrastFailure(c, ratio));
      }),
      { numRuns: 200 },
    );
  });

  // **Validates: Requirements 3.1, 3.2, 3.5, 3.6**
  it('the full matrix passes (exhaustive)', () => {
    expect(contrastFailures(skeletonTokens, SKELETON_LABEL)).toEqual([]);
    expect(() => assertContrastMatrix(skeletonTokens, SKELETON_LABEL)).not.toThrow();
  });

  // **Validates: Requirements 3.6**
  it('a failing pair is reported with Theme, token set, token names, and ratio', () => {
    const bad: ThemedTokens = {
      light: { ...lightTokens, color: { ...lightTokens.color, accent: '#f7efe4' } },
      night: nightMapTokens,
    };
    expect(() => assertContrastMatrix(bad, 'broken set')).toThrowError(
      /\[light\] token set "broken set": accent .* on surface .* contrast 1\.\d\d:1, needs at least 4\.5:1/,
    );
    expect(() => assertContrastMatrix(bad, 'broken set')).toThrowError(/accent \(focus\).* on bg/);
  });
});

const here = dirname(fileURLToPath(import.meta.url));

/** The `background` of the `.cl-card` rule in shell.css, when that rule exists (task 3.1 adds it). */
function cardCssSurfaceAlpha(): number | undefined {
  const css = readFileSync(join(here, 'shell.css'), 'utf8');
  const rule = /(^|\n)\.cl-card\s*\{([^}]*)\}/.exec(css);
  if (!rule) return undefined;
  const bg = /background(?:-color)?\s*:\s*([^;]+);/.exec(rule[2] ?? '');
  if (!bg) return undefined;
  const mix = /color-mix\([^)]*?(\d+(?:\.\d+)?)%/.exec(bg[1] ?? '');
  return mix ? Number(mix[1]) / 100 : 1;
}

describe('Feature: ui-polish, Property 3: Card contrast survives with or without backdrop-filter', () => {
  const themes = fc.constantFrom(...CONTRAST_THEMES);
  const fgNames = fc.constantFrom<'text' | 'textMuted' | 'accent'>('text', 'textMuted', 'accent');
  const baseColors = fc.constantFrom('#000000', '#ffffff');

  // **Validates: Requirements 3.4**
  it('surface alpha is at least 0.92', () => {
    expect(CARD_SURFACE_ALPHA).toBeGreaterThanOrEqual(0.92);
    expect(CARD_SURFACE_ALPHA).toBeLessThanOrEqual(1);
    const cssAlpha = cardCssSurfaceAlpha();
    if (cssAlpha !== undefined) expect(cssAlpha).toBeGreaterThanOrEqual(0.92);
  });

  // **Validates: Requirements 3.1, 3.4**
  it('text, textMuted, accent keep 4.5:1 over the surface composited on black and on white', () => {
    fc.assert(
      fc.property(themes, fgNames, baseColors, (theme, fgName, base) => {
        const color = skeletonTokens[theme].color;
        const card = compositeOver(color.surface, CARD_SURFACE_ALPHA, base);
        const ratio = contrastRatio(color[fgName], card);
        if (ratio < TEXT_CONTRAST_MIN) {
          throw new Error(
            `[${theme}] token set "${SKELETON_LABEL}": ${fgName} (${color[fgName]}) on card surface ` +
              `over ${base} (${card}) has contrast ${ratio.toFixed(2)}:1, needs at least ${TEXT_CONTRAST_MIN}:1`,
          );
        }
      }),
      { numRuns: 100 },
    );
  });
});
