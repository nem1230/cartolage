import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrastRatio, resolveThemeTokens } from '@cartolage/skeleton';
import { assertContrastMatrix } from '@cartolage/skeleton/testing/contrast-matrix';
import { config } from './config';
import { THEME_BY_MODE } from './theme-override';

const themed = () => ({
  light: resolveThemeTokens('light', config),
  night: resolveThemeTokens('night', config),
});

describe('Detours merged-token contrast', () => {
  // Feature: ui-polish, Property 2: Contrast holds for every Theme × token-set × fg × bg (Detours set)
  // **Validates: Requirements 3.1, 3.2, 3.6, 17.1**
  it('every Theme x fg x bg pair passes for the Detours merged tokens', () => {
    const tokens = themed();
    fc.assert(
      fc.property(fc.constantFrom('light', 'night'), () => {
        assertContrastMatrix(tokens, 'detours');
      }),
      { numRuns: 100 },
    );
    expect(() => assertContrastMatrix(tokens, 'detours')).not.toThrow();
  });

  it('sets the per-Theme accents through the skeleton theme mechanism', () => {
    const { light, night } = themed();
    expect(light.color.accent).toBe('#a83506');
    expect(night.color.accent).toBe('#ff9466');
    expect(config.themeByMode).toBe(THEME_BY_MODE);
  });

  it('keeps the light accent at least 5.5:1 against surface and bg', () => {
    const { light } = themed();
    expect(contrastRatio(light.color.accent, light.color.surface)).toBeGreaterThanOrEqual(5.5);
    expect(contrastRatio(light.color.accent, light.color.bg)).toBeGreaterThanOrEqual(5.5);
  });
});
