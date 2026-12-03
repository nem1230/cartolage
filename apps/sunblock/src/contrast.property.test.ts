import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrastRatio, resolveThemeTokens } from '@cartolage/skeleton';
import {
  assertContrastMatrix,
  contrastCases,
  type ThemedTokens,
} from '@cartolage/skeleton/testing/contrast-matrix';
import { config } from './config';

const themed = (): ThemedTokens => ({
  light: resolveThemeTokens('light', config),
  night: resolveThemeTokens('night', config),
});

describe('Sunblock merged-token contrast', () => {
  // Feature: ui-polish, Property 2: Contrast holds for every Theme × token-set × fg × bg (Sunblock set)
  // **Validates: Requirements 3.1, 3.2, 3.6, 14.1**
  it('every Theme x fg x bg pair passes for the Sunblock merged tokens', () => {
    const tokens = themed();
    fc.assert(
      fc.property(fc.constantFrom('light', 'night'), () => {
        assertContrastMatrix(tokens, 'sunblock');
      }),
      { numRuns: 100 },
    );
    expect(() => assertContrastMatrix(tokens, 'sunblock')).not.toThrow();
  });

  it('checks the full matrix: text/textMuted/accent x surface/bg, accent focus, notice, per Theme', () => {
    const cases = contrastCases(themed(), 'sunblock');
    // Per Theme: 3 fg x 2 bg text + 2 focus + 1 notice = 9.
    expect(cases).toHaveLength(18);
    for (const theme of ['light', 'night'] as const) {
      const own = cases.filter((c) => c.theme === theme);
      expect(own.filter((c) => c.kind === 'text')).toHaveLength(6);
      expect(own.filter((c) => c.kind === 'text').every((c) => c.threshold === 4.5)).toBe(true);
      const focus = own.filter((c) => c.kind === 'focus');
      expect(focus.map((c) => c.bgName).sort()).toEqual(['bg', 'surface']);
      expect(focus.every((c) => c.fgName === 'accent' && c.threshold === 3)).toBe(true);
      const notice = own.filter((c) => c.kind === 'notice');
      expect(notice).toHaveLength(1);
      expect([notice[0]?.fgName, notice[0]?.bgName, notice[0]?.threshold]).toEqual([
        'noticeText',
        'notice',
        4.5,
      ]);
    }
    expect(cases.every((c) => c.label === 'sunblock')).toBe(true);
  });

  it('uses the Sunblock accents and they clear 4.5:1 against surface and bg in both Themes', () => {
    const { light, night } = themed();
    expect(light.color.accent.toLowerCase()).toBe('#0f6c73');
    expect(night.color.accent.toLowerCase()).toBe('#5fd0cf');
    for (const [tokens, accent] of [
      [light, '#0f6c73'],
      [night, '#5fd0cf'],
    ] as const) {
      expect(contrastRatio(accent, tokens.color.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(accent, tokens.color.bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('reports Theme, token set, token names and ratio for a deliberately broken light accent', () => {
    const tokens = themed();
    const broken: ThemedTokens = {
      ...tokens,
      light: { ...tokens.light, color: { ...tokens.light.color, accent: '#ffff99' } },
    };
    let message = '';
    try {
      assertContrastMatrix(broken, 'sunblock');
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('[light]');
    expect(message).toContain('token set "sunblock"');
    expect(message).toContain('accent (#ffff99) on surface');
    expect(message).toContain('accent (#ffff99) on bg');
    expect(message).toContain('accent (focus)');
    expect(message).toMatch(/has contrast \d+\.\d{2}:1, needs at least 4\.5:1/);
    expect(message).toMatch(/needs at least 3:1/);
    expect(message).not.toContain('[night]');
  });

  it('reports the night Theme when only the night accent is broken', () => {
    const tokens = themed();
    const broken: ThemedTokens = {
      ...tokens,
      night: { ...tokens.night, color: { ...tokens.night.color, accent: '#111111' } },
    };
    expect(() => assertContrastMatrix(broken, 'sunblock')).toThrow(/\[night\] token set "sunblock": accent \(#111111\)/);
  });
});
