import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { defaultOrnaments } from './defaults';
import { isUsableSvg, resolveOrnaments } from './resolve';
import { ORNAMENT_ROLES } from './types';
import type { OrnamentAsset, OrnamentRole, OrnamentSet, OrnamentSets } from './types';

// Feature: ui-polish, Property 16: Every ornament role resolves to a non-empty asset
// **Validates: Requirements 24.3, 24.10**

const THEMES = ['light', 'night'] as const;
type Theme = (typeof THEMES)[number];

const NUM_RUNS = 200;

const themeArb = fc.constantFrom<Theme>(...THEMES);

/** Usable override: a well-formed svg with a unique marker so it is distinguishable from defaults. */
const usableAssetArb: fc.Arbitrary<OrnamentAsset> = fc
  .tuple(fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 1, max: 20 }))
  .map(([n, w]) => ({
    svg: `<svg viewBox="0 0 24 24"><path d="M0 0h${w}" data-n="${n}"/></svg>`,
  }));

/** Unusable override: empty, whitespace, not an svg, script element, or inline handler. */
const unusableAssetArb: fc.Arbitrary<OrnamentAsset> = fc
  .constantFrom(
    '',
    '   ',
    '<div></div>',
    'plain text',
    '<svg viewBox="0 0 24 24"><script>x()</script></svg>',
    '<svg onload="x()"></svg>',
    '<svg><path onclick = "x()"/></svg>',
    '<svg viewBox="0 0 24 24"><path/>',
  )
  .map((svg) => ({ svg }));

type Entry = { kind: 'none' } | { kind: 'usable'; asset: OrnamentAsset } | { kind: 'unusable'; asset: OrnamentAsset };

const entryArb: fc.Arbitrary<Entry> = fc.oneof(
  fc.constant<Entry>({ kind: 'none' }),
  usableAssetArb.map((asset): Entry => ({ kind: 'usable', asset })),
  unusableAssetArb.map((asset): Entry => ({ kind: 'unusable', asset })),
);

/** One entry decision per role, for each theme. */
const planArb: fc.Arbitrary<Record<Theme, Record<OrnamentRole, Entry>>> = fc.record({
  light: fc.record(Object.fromEntries(ORNAMENT_ROLES.map((r) => [r, entryArb])) as Record<OrnamentRole, fc.Arbitrary<Entry>>),
  night: fc.record(Object.fromEntries(ORNAMENT_ROLES.map((r) => [r, entryArb])) as Record<OrnamentRole, fc.Arbitrary<Entry>>),
});

function buildOverride(plan: Record<Theme, Record<OrnamentRole, Entry>>): OrnamentSets {
  const out: OrnamentSets = { light: {}, night: {} };
  for (const theme of THEMES) {
    const set: OrnamentSet = {};
    for (const role of ORNAMENT_ROLES) {
      const entry = plan[theme][role];
      if (entry.kind !== 'none') set[role] = entry.asset;
    }
    out[theme] = set;
  }
  return out;
}

describe('Feature: ui-polish, Property 16: Every ornament role resolves to a non-empty asset', () => {
  it('the default Ornament_Set defines a non-empty usable svg for every role and theme', () => {
    fc.assert(
      fc.property(themeArb, fc.constantFrom(...ORNAMENT_ROLES), (theme, role) => {
        const svg = defaultOrnaments[theme][role]?.svg;
        expect(typeof svg).toBe('string');
        expect(svg.trim().length).toBeGreaterThan(0);
        expect(isUsableSvg(svg)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('resolveOrnaments returns usable overrides, and the default for every other role', () => {
    fc.assert(
      fc.property(planArb, themeArb, (plan, theme) => {
        const resolved = resolveOrnaments(theme, buildOverride(plan));
        for (const role of ORNAMENT_ROLES) {
          const entry = plan[theme][role];
          const asset = resolved[role];
          // Every role resolves to a non-empty, usable asset.
          expect(asset).toBeDefined();
          expect(asset.svg.trim().length).toBeGreaterThan(0);
          expect(isUsableSvg(asset.svg)).toBe(true);
          if (entry.kind === 'usable') {
            expect(asset).toBe(entry.asset);
          } else {
            // No entry, or an unusable one: falls back to the default.
            expect(asset).toBe(defaultOrnaments[theme][role]);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('a missing override or an override for the other theme yields the defaults', () => {
    fc.assert(
      fc.property(planArb, themeArb, (plan, theme) => {
        const other: Theme = theme === 'light' ? 'night' : 'light';
        const full = buildOverride(plan);
        const onlyOther: Partial<OrnamentSets> = { [other]: full[other] };
        for (const override of [undefined, {}, onlyOther] as Array<Partial<OrnamentSets> | undefined>) {
          const resolved = resolveOrnaments(theme, override);
          for (const role of ORNAMENT_ROLES) {
            expect(resolved[role]).toBe(defaultOrnaments[theme][role]);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
