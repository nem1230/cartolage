import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { arbHoverSequence } from '../testing/hover-sequence';
import { createFakeMap } from '../testing/fake-map';
import { attachMapInteraction } from './interaction';

// Feature: map-feature-click-fix, Property 2: Preservation (hover reporting)
// Validates: Requirements 3.8

const POINT = { x: 10, y: 10 };

function run(sequence: ReadonlyArray<ReadonlyArray<string | number>>) {
  const map = createFakeMap();
  map.addSource('areas', { type: 'geojson' });
  map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas' });
  const onHover = vi.fn();
  attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onHover }));

  for (const hits of sequence) {
    map.setRenderedFeatures(hits.map((id) => ({ layerId: 'area-fill', id })));
    map.fire('mousemove', { point: POINT });
  }
  const afterMoves = onHover.mock.calls.map((c) => c[0] as string | number | null);
  map.fire('mouseout');
  const afterLeave = onHover.mock.calls.map((c) => c[0] as string | number | null);
  return { afterMoves, afterLeave };
}

describe('hover reporting property', () => {
  it('never reports the same id twice in a row, and mouseout adds null only if something was hovered', () => {
    fc.assert(
      fc.property(arbHoverSequence, (sequence) => {
        const { afterMoves, afterLeave } = run(sequence);

        // No back-to-back repeats, including at the mouseout boundary.
        for (let i = 1; i < afterLeave.length; i += 1) {
          expect(afterLeave[i]).not.toBe(afterLeave[i - 1]);
        }
        // The very first report is never null (nothing was hovered yet).
        if (afterLeave.length > 0) expect(afterLeave[0]).not.toBeNull();

        // What the pointer ended on: the topmost feature of the last move, or open map.
        const last = sequence.length === 0 ? undefined : sequence[sequence.length - 1];
        const endedOnFeature = last !== undefined && last.length > 0;
        const added = afterLeave.slice(afterMoves.length);
        expect(added).toEqual(endedOnFeature ? [null] : []);
      }),
    );
  });

  it('reports exactly the changes of the topmost hovered id', () => {
    fc.assert(
      fc.property(arbHoverSequence, (sequence) => {
        const { afterMoves } = run(sequence);

        const expected: Array<string | number | null> = [];
        let hovered: string | number | null = null;
        for (const hits of sequence) {
          const id = hits.length > 0 ? (hits[0] as string | number) : null;
          if (id !== hovered) {
            hovered = id;
            expected.push(id);
          }
        }
        expect(afterMoves).toEqual(expected);
      }),
    );
  });
});
