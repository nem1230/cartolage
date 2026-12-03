import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { partialTokenOverrideArb } from '../testing/ui-polish';
import { lightTokens, mergeTokens, nightMapTokens, type DeepPartial, type DesignTokens } from './tokens';

const str = fc.string({ minLength: 1, maxLength: 12 });
const palette = fc.array(str, { minLength: 1, maxLength: 6 });
const typeStep = fc.record({ size: str, lineHeight: str });

function overridesArb(): fc.Arbitrary<Record<string, Record<string, unknown>>> {
  return fc.dictionary(str, fc.dictionary(str, str), { maxKeys: 3 });
}

const tokensArb: fc.Arbitrary<DesignTokens> = fc.record({
  color: fc.record({
    bg: str, surface: str, text: str, textMuted: str,
    accent: str, border: str, danger: str, noData: str, notice: str, noticeText: str,
  }),
  spacing: fc.record({ xs: str, sm: str, md: str, lg: str, xl: str, '2xl': str }),
  type: fc.record({ sm: typeStep, md: typeStep, lg: typeStep, xl: typeStep, display: typeStep }),
  radius: fc.record({ sm: str, md: str, lg: str }),
  palettes: fc.record({
    viridis: palette, magma: palette, blues: palette, cividis: palette, oranges: palette,
    warmSand: palette, greens: palette,
  }),
  categorical: fc.tuple(str, str, str, str, str, str, str, str),
  font: fc.record({ display: str, ui: str }),
  elevation: fc.record({ card: str, raised: str }),
  blur: str,
  motion: fc.constant({ fast: '150ms', base: '250ms', slow: '600ms' } as const),
  basemap: fc.record({ lightStyleUrl: str, nightStyleUrl: str }),
  basemapOverrides: fc.record({ light: overridesArb(), night: overridesArb() }),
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
      accent: str, border: str, danger: str, noData: str, notice: str, noticeText: str,
    }),
    spacing: partial({ xs: str, sm: str, md: str, lg: str, xl: str, '2xl': str }),
    type: fc.record(
      { sm: partial({ size: str, lineHeight: str }), md: partial({ size: str }), lg: partial({ lineHeight: str }) },
      { requiredKeys: [] },
    ),
    radius: partial({ sm: str, md: str, lg: str }),
    palettes: partial({
      viridis: palette, magma: palette, blues: palette, cividis: palette, oranges: palette,
      warmSand: palette, greens: palette,
    }),
    categorical: fc.tuple(str, str, str, str, str, str, str, str),
    font: partial({ display: str, ui: str }),
    elevation: partial({ card: str, raised: str }),
    blur: str,
    basemap: partial({ lightStyleUrl: str, nightStyleUrl: str }),
  },
  { requiredKeys: [] },
) as never;

/** Reads a nested value; `undefined` when any segment is missing. */
function get(obj: unknown, path: string[]): unknown {
  let cur: unknown = obj;
  for (const k of path) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    if (!Object.hasOwn(cur, k)) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** Own-property read: inherited members (`constructor`, ...) read as `undefined`. */
function own(obj: Record<string, unknown>, k: string): unknown {
  return Object.hasOwn(obj, k) ? obj[k] : undefined;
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

// ---------------------------------------------------------------------------
// ui-polish Property 1: Token merge is a pure deep merge
// ---------------------------------------------------------------------------

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every override leaf (arrays and primitives are leaves) must be present in `merged`; arrays replace whole. */
function expectOverrideLeaves(override: unknown, merged: unknown, path: string[]): void {
  if (override === undefined) return;
  if (isPlain(override)) {
    for (const [k, v] of Object.entries(override)) expectOverrideLeaves(v, get(merged, [k]), [...path, k]);
    return;
  }
  expect(merged, `override leaf at ${path.join('.')}`).toEqual(override);
  if (Array.isArray(override)) {
    // Replaced whole: same length and contents as the override, not a blend with the base array.
    expect(Array.isArray(merged)).toBe(true);
    expect((merged as unknown[]).length).toBe(override.length);
  }
}

/** Every base leaf that the override does not define must equal base in `merged`. */
function expectBaseLeaves(base: unknown, override: unknown, merged: unknown, path: string[]): void {
  if (override === undefined) {
    expect(merged, `absent key at ${path.join('.')}`).toEqual(base);
    return;
  }
  if (isPlain(base) && isPlain(override)) {
    for (const k of Object.keys(base)) {
      expectBaseLeaves(base[k], own(override, k), get(merged, [k]), [...path, k]);
    }
  }
}

/** Collects every object/array reachable from `root`. */
function collectObjects(root: unknown, into = new Set<object>()): Set<object> {
  if (typeof root !== 'object' || root === null || into.has(root)) return into;
  into.add(root);
  for (const v of Object.values(root)) collectObjects(v, into);
  return into;
}

function deepFreeze<T>(root: T): T {
  for (const o of collectObjects(root)) Object.freeze(o);
  return root;
}

/** Sets every key of `base` that `override` omits to an explicit `undefined`, recursively. */
function withExplicitUndefined(base: unknown, override: unknown): unknown {
  if (!isPlain(base) || (override !== undefined && !isPlain(override))) return override;
  const o = (override ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...o };
  for (const k of Object.keys(base)) {
    const value = Object.hasOwn(o, k) ? withExplicitUndefined(base[k], o[k]) : undefined;
    // defineProperty keeps a `__proto__` key an ordinary own data key.
    Object.defineProperty(out, k, { value, writable: true, enumerable: true, configurable: true });
  }
  return out;
}

const baseTokensArb: fc.Arbitrary<DesignTokens> = fc.oneof(
  tokensArb,
  fc.constant(lightTokens),
  fc.constant(nightMapTokens),
);

describe('mergeTokens: ui-polish Property 1', () => {
  // Feature: ui-polish, Property 1: Token merge is a pure deep merge
  // **Validates: Requirements 2.9**
  it('every override leaf wins, arrays replace whole, every absent key equals base', () => {
    fc.assert(
      fc.property(baseTokensArb, partialTokenOverrideArb, (base, override) => {
        const merged = mergeTokens(base, override);
        expectOverrideLeaves(override, merged, []);
        expectBaseLeaves(base, override, merged, []);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: ui-polish, Property 1: Token merge is a pure deep merge
  // **Validates: Requirements 2.9**
  it('explicit undefined keys fall back to base', () => {
    fc.assert(
      fc.property(baseTokensArb, partialTokenOverrideArb, (base, partialOverride) => {
        const override = withExplicitUndefined(base, partialOverride) as DeepPartial<DesignTokens>;
        const merged = mergeTokens(base, override);
        expectOverrideLeaves(override, merged, []);
        expectBaseLeaves(base, override, merged, []);
        expect(Object.values(merged).every((v) => v !== undefined)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: ui-polish, Property 1: Token merge is a pure deep merge
  // **Validates: Requirements 2.9**
  it('is pure: frozen inputs are untouched and the result shares no objects with them', () => {
    fc.assert(
      fc.property(baseTokensArb, partialTokenOverrideArb, (rawBase, rawOverride) => {
        const base = deepFreeze(structuredClone(rawBase));
        const override = deepFreeze(structuredClone(rawOverride));
        const baseBefore = structuredClone(base);
        const overrideBefore = structuredClone(override);

        const merged = mergeTokens(base, override);

        expect(base).toEqual(baseBefore);
        expect(override).toEqual(overrideBefore);
        const inputObjects = new Set([...collectObjects(base), ...collectObjects(override)]);
        for (const o of collectObjects(merged)) expect(inputObjects.has(o)).toBe(false);
        // Same inputs, same output.
        expect(mergeTokens(base, override)).toEqual(merged);
      }),
      { numRuns: 200 },
    );
  });
});
