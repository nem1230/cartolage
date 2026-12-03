import fc from 'fast-check';

/**
 * Operation sequences for the selection outline property test.
 * Ids are invented integers. Data reloads renumber the ids, the way a new data load does.
 */

/** Largest integer used in a selection id. Mounted ids can reach OFFSET_MAX + COUNT_MAX - 1. */
export const SELECTION_ID_MAX = 30;

export interface SelectionData {
  /** First feature id. */
  offset: number;
  /** Number of features, with ids offset .. offset + count - 1. */
  count: number;
}

export type SelectionOp =
  /** The user (or the map) selects an id, or clears with `null`. */
  | { kind: 'select'; id: string | null }
  /** Data reload with renumbered ids: mountAll, then select(storedSelectedId). */
  | { kind: 'reload'; data: SelectionData }
  /**
   * Style swap: everything on the map is gone. Selections can arrive while the style is empty.
   * Then, as on `style.load`: mountAll, then select(storedSelectedId).
   */
  | { kind: 'reset'; gapSelects: Array<string | null> }
  /** A runtime-value push; `values[i]` goes to the i-th mounted feature. */
  | { kind: 'push'; values: number[] };

export interface SelectionScenario {
  initial: SelectionData;
  ops: SelectionOp[];
}

/** An integer string that may or may not name a mounted feature. */
export const arbSelectionId: fc.Arbitrary<string | null> = fc.option(
  fc.integer({ min: 0, max: SELECTION_ID_MAX }).map(String),
  { nil: null, freq: 6 },
);

export const arbSelectionData: fc.Arbitrary<SelectionData> = fc.record({
  offset: fc.integer({ min: 0, max: 20 }),
  count: fc.integer({ min: 0, max: 8 }),
});

export const arbSelectionOp: fc.Arbitrary<SelectionOp> = fc.oneof(
  { weight: 5, arbitrary: arbSelectionId.map((id): SelectionOp => ({ kind: 'select', id })) },
  { weight: 2, arbitrary: arbSelectionData.map((data): SelectionOp => ({ kind: 'reload', data })) },
  {
    weight: 2,
    arbitrary: fc
      .array(arbSelectionId, { maxLength: 2 })
      .map((gapSelects): SelectionOp => ({ kind: 'reset', gapSelects })),
  },
  {
    weight: 1,
    arbitrary: fc
      .array(fc.integer({ min: 0, max: 100 }), { minLength: 8, maxLength: 8 })
      .map((values): SelectionOp => ({ kind: 'push', values })),
  },
);

export const arbSelectionScenario: fc.Arbitrary<SelectionScenario> = fc.record({
  initial: arbSelectionData,
  ops: fc.array(arbSelectionOp, { minLength: 1, maxLength: 25 }),
});

/** A point FeatureCollection with the integer ids of `data`. */
export function selectionFeatures(data: SelectionData): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: Array.from({ length: data.count }, (_, i) => ({
      type: 'Feature' as const,
      id: data.offset + i,
      properties: {},
      geometry: { type: 'Point' as const, coordinates: [i * 0.01, 0] as [number, number] },
    })),
  };
}
