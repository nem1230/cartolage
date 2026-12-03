import fc from 'fast-check';

/** An invented feature id, as a GeoJSON source delivers it (integers) plus a few strings. Includes 0. */
export const arbFeatureId: fc.Arbitrary<string | number> = fc.oneof(
  fc.integer({ min: 0, max: 4 }),
  fc.constantFrom('a', 'b'),
);

/**
 * What lies under the pointer at one mousemove: the ids of the rendered features, topmost first.
 * An empty list means open map.
 */
export const arbPointerHits: fc.Arbitrary<Array<string | number>> = fc.array(arbFeatureId, {
  minLength: 0,
  maxLength: 3,
});

/** A sequence of mousemoves, each over some features. */
export const arbHoverSequence: fc.Arbitrary<Array<Array<string | number>>> = fc.array(arbPointerHits, {
  minLength: 0,
  maxLength: 25,
});
