/**
 * Shared fast-check generators for the ui-polish properties.
 * Everything here is generic: ids, geometry and colors are invented.
 */
import fc from 'fast-check';
import type { LngLat } from '../area';
import type { LayerDef } from '../layers/types';
import type { BasemapOverrides, ColorRole, DeepPartial, DesignTokens, PaletteName } from '../ui/tokens';
import type { FakeLayerSpec } from './fake-map';

const COLOR_ROLES: readonly ColorRole[] = [
  'bg',
  'surface',
  'text',
  'textMuted',
  'accent',
  'border',
  'danger',
  'noData',
  'notice',
  'noticeText',
];

const PALETTE_NAMES: readonly PaletteName[] = [
  'viridis',
  'magma',
  'blues',
  'cividis',
  'oranges',
  'warmSand',
  'greens',
];

/** `#rrggbb`, lower case. */
export const hexColorArb: fc.Arbitrary<string> = fc
  .integer({ min: 0, max: 0xffffff })
  .map((n) => `#${n.toString(16).padStart(6, '0')}`);

const sizeArb: fc.Arbitrary<string> = fc.integer({ min: 0, max: 64 }).map((n) => `${n}px`);

const categoricalArb = fc.tuple(
  hexColorArb,
  hexColorArb,
  hexColorArb,
  hexColorArb,
  hexColorArb,
  hexColorArb,
  hexColorArb,
  hexColorArb,
);

const basemapOverridesArb: fc.Arbitrary<BasemapOverrides> = fc.dictionary(
  fc.stringMatching(/^[a-z_]{3,10}$/),
  fc.dictionary(
    fc.constantFrom('fill-color', 'line-color', 'background-color', 'fill-opacity'),
    fc.oneof(hexColorArb, fc.double({ min: 0, max: 1, noNaN: true })),
    { maxKeys: 3 },
  ),
  { maxKeys: 4 },
);

/**
 * Partial token overrides (`DeepPartial<DesignTokens>`). Any subset of keys may be present, at any
 * depth; arrays are always complete tuples or whole palettes, as `mergeTokens` replaces arrays whole.
 */
export const partialTokenOverrideArb: fc.Arbitrary<DeepPartial<DesignTokens>> = fc.record(
  {
    color: fc.record(
      Object.fromEntries(COLOR_ROLES.map((role) => [role, hexColorArb])) as Record<ColorRole, fc.Arbitrary<string>>,
      { requiredKeys: [] },
    ),
    spacing: fc.record(
      { xs: sizeArb, sm: sizeArb, md: sizeArb, lg: sizeArb, xl: sizeArb, '2xl': sizeArb },
      { requiredKeys: [] },
    ),
    radius: fc.record({ sm: sizeArb, md: sizeArb, lg: sizeArb }, { requiredKeys: [] }),
    palettes: fc.record(
      Object.fromEntries(
        PALETTE_NAMES.map((name) => [name, fc.array(hexColorArb, { minLength: 2, maxLength: 9 })]),
      ) as Record<PaletteName, fc.Arbitrary<string[]>>,
      { requiredKeys: [] },
    ),
    categorical: categoricalArb,
    blur: sizeArb,
    basemap: fc.record(
      { lightStyleUrl: fc.webUrl(), nightStyleUrl: fc.webUrl() },
      { requiredKeys: [] },
    ),
    basemapOverrides: fc.record(
      { light: basemapOverridesArb, night: basemapOverridesArb },
      { requiredKeys: [] },
    ),
  },
  { requiredKeys: [] },
) as fc.Arbitrary<DeepPartial<DesignTokens>>;

/** Layer ids that skeleton code reserves for itself. */
const RESERVED_LAYER_IDS: readonly string[] = ['cl-area-outline'];

/**
 * 1 to 10 layer definitions with unique ids, mixed types and palettes. Every `source` is `source`
 * (default `'areas'`). Choropleths carry a `property`; runtime-value layers carry a `range`.
 */
export function layerDefSetArb(
  options: { minLength?: number; maxLength?: number; source?: string } = {},
): fc.Arbitrary<LayerDef[]> {
  const { minLength = 1, maxLength = 10, source = 'areas' } = options;
  const idArb = fc
    .stringMatching(/^[a-z][a-z0-9-]{2,9}$/)
    .filter((id) => !RESERVED_LAYER_IDS.includes(id) && id !== source);
  return fc.uniqueArray(idArb, { minLength, maxLength }).chain((ids) =>
    fc
      .array(
        fc.record({
          type: fc.constantFrom<LayerDef['type']>('choropleth', 'points', 'runtime-value'),
          palette: fc.constantFrom(...PALETTE_NAMES),
          classes: fc.integer({ min: 2, max: 7 }),
          visibleByDefault: fc.option(fc.boolean(), { nil: undefined }),
          min: fc.integer({ min: -50, max: 50 }),
          span: fc.integer({ min: 1, max: 100 }),
        }),
        { minLength: ids.length, maxLength: ids.length },
      )
      .map((specs) =>
        ids.map((id, i): LayerDef => {
          const s = specs[i]!;
          return {
            id,
            source,
            type: s.type,
            property: 'v',
            palette: s.palette,
            legend: { title: id, classes: s.classes },
            ...(s.visibleByDefault === undefined ? {} : { visibleByDefault: s.visibleByDefault }),
            ...(s.type === 'runtime-value' ? { range: { min: s.min, max: s.min + s.span } } : {}),
          };
        }),
      ),
  );
}

export interface PointItem {
  /** Unique integer id, usable as a feature id. */
  id: number;
  coordinates: LngLat;
}

/**
 * Point sets with unique integer ids. Coordinates are valid `[lng, lat]` and may coincide or sit
 * on top of each other, to stress clustering. The count is `0..maxLength` (default 0..60).
 */
export function pointSetArb(options: { minLength?: number; maxLength?: number } = {}): fc.Arbitrary<PointItem[]> {
  const { minLength = 0, maxLength = 60 } = options;
  const coordinates: fc.Arbitrary<LngLat> = fc
    .tuple(fc.integer({ min: -1800, max: 1800 }), fc.integer({ min: -900, max: 900 }))
    .map(([lng, lat]): LngLat => [lng / 10 + 0, lat / 10 + 0]);
  return fc
    .uniqueArray(fc.integer({ min: 0, max: 10_000 }), { minLength, maxLength })
    .chain((ids) =>
      fc
        .array(coordinates, { minLength: ids.length, maxLength: ids.length })
        .map((coords) => ids.map((id, i): PointItem => ({ id, coordinates: coords[i]! }))),
    );
}

/** A point FeatureCollection with the integer ids and `[lng, lat]` coordinates of `points`. */
export function pointCollection(points: readonly PointItem[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: points.map((p) => ({
      type: 'Feature' as const,
      id: p.id,
      properties: { id: p.id },
      geometry: { type: 'Point' as const, coordinates: [...p.coordinates] },
    })),
  };
}

export interface PlanItem {
  id: string;
}

export interface PlanGroup {
  id: string;
  items: PlanItem[];
}

export interface OrderedGroupPlan {
  groups: PlanGroup[];
}

/**
 * Ordered-group plans: 1 to 3 groups, each an ordered list of items. Item ids are unique across the
 * whole plan, group ids are `group-1..group-N`. Groups may be empty but the plan has at least one item.
 */
export const orderedGroupPlanArb: fc.Arbitrary<OrderedGroupPlan> = fc
  .integer({ min: 1, max: 3 })
  .chain((groupCount) =>
    fc
      .array(fc.integer({ min: 0, max: 6 }), { minLength: groupCount, maxLength: groupCount })
      .filter((sizes) => sizes.some((n) => n > 0))
      .map((sizes) => {
        let next = 0;
        return {
          groups: sizes.map((size, g): PlanGroup => ({
            id: `group-${g + 1}`,
            items: Array.from({ length: size }, (): PlanItem => ({ id: `item-${next++}` })),
          })),
        };
      }),
  );

/** Operations on an ordered-group plan, indexed so they stay valid for any plan. */
export type PlanOp =
  | { kind: 'reorder'; fromGroup: number; fromIndex: number; toIndex: number }
  | { kind: 'step'; group: number; index: number; direction: 'up' | 'down' }
  | { kind: 'moveToGroup'; fromGroup: number; fromIndex: number; toGroup: number };

/** Raw indexes; apply modulo the live sizes so the same op list works on any plan. */
export const planOpSequenceArb: fc.Arbitrary<PlanOp[]> = fc.array(
  fc.oneof(
    fc.record({
      kind: fc.constant('reorder' as const),
      fromGroup: fc.nat({ max: 5 }),
      fromIndex: fc.nat({ max: 20 }),
      toIndex: fc.nat({ max: 20 }),
    }),
    fc.record({
      kind: fc.constant('step' as const),
      group: fc.nat({ max: 5 }),
      index: fc.nat({ max: 20 }),
      direction: fc.constantFrom('up' as const, 'down' as const),
    }),
    fc.record({
      kind: fc.constant('moveToGroup' as const),
      fromGroup: fc.nat({ max: 5 }),
      fromIndex: fc.nat({ max: 20 }),
      toGroup: fc.nat({ max: 5 }),
    }),
  ),
  { maxLength: 12 },
);

const STYLE_LAYER_TYPES_NO_LABELS = ['background', 'fill', 'line', 'raster', 'circle'] as const;

function styleLayersArb(withSymbols: boolean): fc.Arbitrary<FakeLayerSpec[]> {
  const nonSymbol = fc.constantFrom(...STYLE_LAYER_TYPES_NO_LABELS);
  const typeArb: fc.Arbitrary<string> = withSymbols
    ? fc.oneof({ weight: 3, arbitrary: nonSymbol }, { weight: 1, arbitrary: fc.constant('symbol') })
    : nonSymbol;
  return fc.array(typeArb, { minLength: withSymbols ? 1 : 0, maxLength: 12 }).map((types) => {
    // Guarantee at least one symbol layer when requested, at a position the types array chose.
    const list = withSymbols && !types.includes('symbol') ? [...types, 'symbol'] : types;
    return list.map((type, i): FakeLayerSpec => ({ id: `base-${i}`, type, source: 'base-source' }));
  });
}

/** Basemap style layer lists that contain at least one `symbol` (label) layer, anywhere in the stack. */
export const styleLayersWithSymbolsArb: fc.Arbitrary<FakeLayerSpec[]> = styleLayersArb(true);

/** Basemap style layer lists with no `symbol` layer (possibly empty). */
export const styleLayersWithoutSymbolsArb: fc.Arbitrary<FakeLayerSpec[]> = styleLayersArb(false);

/** Either kind of style layer list. */
export const anyStyleLayersArb: fc.Arbitrary<FakeLayerSpec[]> = fc.oneof(
  styleLayersWithSymbolsArb,
  styleLayersWithoutSymbolsArb,
);

export interface SelectionStep {
  /** Where the selection came from. */
  via: 'map' | 'list';
  /** Feature id to select, or `null` to clear. */
  id: string | null;
}

/**
 * Selection sequences: 0 to 20 steps mixing map clicks and list picks, each selecting one of
 * `ids` (default `'1'..'8'`) or clearing.
 */
export function selectionSequenceArb(
  ids: readonly string[] = ['1', '2', '3', '4', '5', '6', '7', '8'],
): fc.Arbitrary<SelectionStep[]> {
  return fc.array(
    fc.record({
      via: fc.constantFrom<SelectionStep['via']>('map', 'list'),
      id: fc.option(fc.constantFrom(...ids), { nil: null, freq: 6 }),
    }),
    { maxLength: 20 },
  );
}
