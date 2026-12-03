import fc from 'fast-check';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, it, expect } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { pointCollection, pointSetArb, selectionSequenceArb } from '../testing/ui-polish';
import { lightTokens } from '../ui/tokens';
import { createSelectionOutline } from './selection';

// Feature: ui-polish, Property 7: At most one feature is selected
// **Validates: Requirements 8.3**

const SOURCE = 'areas';
const UNKNOWN_IDS = ['unknown-a', 'unknown-b', '-1', '99999'];

describe('Feature: ui-polish, Property 7: At most one feature is selected', () => {
  it('after every step at most one feature is selected, and it is the last selected (none after a clear or unknown id)', () => {
    fc.assert(
      fc.property(
        pointSetArb({ minLength: 1, maxLength: 20 }).chain((points) =>
          fc.tuple(
            fc.constant(points),
            selectionSequenceArb([...points.map((p) => String(p.id)), ...UNKNOWN_IDS]),
          ),
        ),
        ([points, steps]) => {
          const map = createFakeMap();
          const asMap = map as unknown as MapLibreMap;
          const data = pointCollection(points);
          map.addSource(SOURCE, { type: 'geojson', data });
          const outline = createSelectionOutline(lightTokens);
          outline.mount(asMap, SOURCE, data);

          const known = new Set(points.map((p) => String(p.id)));
          const selectedKeys = (): string[] =>
            Object.entries(map.featureStates())
              .filter(([, state]) => state['selected'] === true)
              .map(([key]) => key);

          for (const step of steps) {
            outline.select(asMap, step.id);
            const selected = selectedKeys();
            expect(selected.length).toBeLessThanOrEqual(1);
            if (step.id !== null && known.has(step.id)) {
              expect(selected).toEqual([`${SOURCE}:${step.id}`]);
            } else {
              expect(selected).toEqual([]);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
