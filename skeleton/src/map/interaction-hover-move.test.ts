import { describe, expect, it, vi } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { attachMapInteraction } from './interaction';

function setup() {
  const map = createFakeMap();
  map.addSource('areas', { type: 'geojson' });
  map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas' });
  const onHover = vi.fn();
  const onHoverMove = vi.fn();
  attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onHover, onHoverMove }));
  return { map, onHover, onHoverMove };
}

describe('onHoverMove (Req 7.1)', () => {
  it('reports the id and pointer on every move over a feature, while onHover reports only changes', () => {
    const { map, onHover, onHoverMove } = setup();
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 7 }]);
    map.fire('mousemove', { point: { x: 10, y: 20 } });
    map.fire('mousemove', { point: { x: 12, y: 22 } });
    expect(onHover.mock.calls).toEqual([[7]]);
    expect(onHoverMove.mock.calls).toEqual([
      [7, { x: 10, y: 20 }],
      [7, { x: 12, y: 22 }],
    ]);
  });

  it('is not called when no feature is under the pointer or the pointer leaves', () => {
    const { map, onHover, onHoverMove } = setup();
    map.setRenderedFeatures([]);
    map.fire('mousemove', { point: { x: 1, y: 1 } });
    map.fire('mouseout');
    expect(onHoverMove).not.toHaveBeenCalled();
    expect(onHover).not.toHaveBeenCalled();
  });
});
