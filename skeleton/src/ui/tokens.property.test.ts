import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mergeTokens, type DeepPartial, type DesignTokens } from './tokens';

const str = fc.string({ minLength: 1, maxLength: 12 });
const palette = fc.array(str, { minLength: 1, maxLength: 6 });
const typeStep = fc.record({ size: str, lineHeight: str });

const tokensArb: fc.Arbitrary<DesignTokens> = fc.record({
  color: fc.record({
    bg: str, surface: str, text: str, textMuted: str,
    accent: str, border: str, danger: str, noData: str,
  }),
  spacing: fc.record({ xs: str, sm: str, md: str, lg: str, xl: str }),
  type: fc.record({ sm: typeStep, md: typeStep, lg: typeStep, xl: typeStep }),
  radius: fc.record({ sm: str, md: str, lg: str }),
  palettes: fc.record({ viridis: palette, magma: palette, blues: palette, cividis: palette, oranges: palette }),
  basemap: fc.record({ lightStyleUrl: str, nightStyleUrl: str }),
});

const opt = <T>(a: fc.Arbitrary<T>): fc.Arbitrary<T | undefined> => fc.option(a, { nil: undefined });
const partial = <T extends Record<string, unknown>>(
  r: { [K in keyof T]: fc.Arbitrary<T[K]> },
): fc.Arbitrary<{ [K in keyof T]?: T[K] }> =>
  fc.record(
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, opt(v as fc.Arbitrary<unknown>)])) as never,
    { requiredKeys: [] },
  ) as never;

const overrideArb: fc.Arbitrary<DeepPartial<DesignTokens>> = fc.record(
  {
    color: partial({
      bg: str, surface: str, text: str, textMuted: str,
      accent: str, border: str, danger: str, noData: str,
    }),
    spacing: partial({ xs: str, sm: str, md: str, lg: str, xl: str }),
    type: fc.record(
      { sm: partial({ size: str, lineHeight: str }), md: partial({ size: str }), lg: partial({ lineHeight: str }) },
      { requiredKeys: [] },
    ),
    radius: partial({ sm: str, md: str, lg: str }),
    palettes: partial({ viridis: palette, magma: palette, blues: palette, cividis: palette, oranges: palette }),
    basemap: partial({ lightStyleUrl: str, nightStyleUrl: str }),
  },
  { requiredKeys: [] },
) as never;

/** Reads a nested value; `undefined` when any segment is missing. */
function get(obj: unknown, path: string[]): unknown {
  let cur: unknown = obj;
  for (const k of path) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** Walks override leaves (arrays and primitives are leaves) and checks them against the result. */
function checkLeaves(
  base: unknown,
  override: unknown,
  merged: unknown,
  path: string[],
): void {
  if (override === undefined) {
    expect(get(merged, path)).toEqual(get(base, path));
    return;
  }
  if (typeof override === 'object' && override !== null && !Array.isArray(override)) {
    const baseHere = get(base, path);
    for (const k of Object.keys(baseHere as object)) {
      checkLeaves(base, (override as Record<string, unknown>)[k], merged, [...path, k]);
    }
    return;
  }
  expect(get(merged, path)).toEqual(override);
}

describe('mergeTokens properties', () => {
  // Feature: skeleton-core, Property 19: Token merge
  // **Validates: Requirements 9.5**
  it('overridden keys take override values, all other keys equal base', () => {
    fc.assert(
      fc.property(tokensArb, overrideArb, (base, override) => {
        const merged = mergeTokens(base, override);
        for (const top of Object.keys(base)) {
          checkLeaves(base, (override as Record<string, unknown>)[top], merged, [top]);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: skeleton-core, Property 19: Token merge
  // **Validates: Requirements 9.5**
  it('does not mutate base or override', () => {
    fc.assert(
      fc.property(tokensArb, overrideArb, (base, override) => {
        const baseBefore = structuredClone(base);
        const overrideBefore = structuredClone(override);
        const merged = mergeTokens(base, override);
        expect(base).toEqual(baseBefore);
        expect(override).toEqual(overrideBefore);
        merged.color.bg = 'mutated';
        (merged.palettes.viridis as string[]).push('mutated');
        expect(base).toEqual(baseBefore);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: skeleton-core, Property 19: Token merge
  // **Validates: Requirements 9.5**
  it('undefined override returns an equal, distinct copy', () => {
    fc.assert(
      fc.property(tokensArb, (base) => {
        const merged = mergeTokens(base);
        expect(merged).toEqual(base);
        expect(merged).not.toBe(base);
        expect(merged.color).not.toBe(base.color);
      }),
      { numRuns: 100 },
    );
  });
});
