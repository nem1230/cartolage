import { describe, expect, it, vi } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { attachMapInteraction } from './interaction';

function setup() {
  const map = createFakeMap();
  map.addSource('areas', { type: 'geojson' });
  map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas' });
  const onHover = vi.fn();
  const onHoverMove = vi.fn();
  const detach = attachMapInteraction(map, () => ({
    interactiveLayerIds: ['area-fill'],
    onHover,
    onHoverMove,
  }));
  return { map, onHover, onHoverMove, detach };
}

describe('hover on map idle', () => {
  it('gives a stationary pointer its hover once the map settles', () => {
    const { map, onHover, onHoverMove } = setup();
    // The pointer arrives while the map is busy (tiles reloading): nothing is under it yet.
    const point = { x: 10, y: 20 };
    map.setRenderedFeatures([]);
    map.fire('mousemove', { point });
    expect(onHover).not.toHaveBeenCalled();

    // The map settles with a feature under the pointer. No new pointer move is needed.
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 7 }]);
    map.fire('idle');
    expect(onHover.mock.calls).toEqual([[7]]);
    expect(onHoverMove.mock.calls).toEqual([[7, { x: 10, y: 20 }]]);
    // The query gets the event's own point object. MapLibre reads a plain copy as "the whole canvas".
    expect(map.queryCalls.at(-1)?.point).toBe(point);
    expect(map.getCanvas().style.cursor).toBe('pointer');

    // Later idle events over the same feature change nothing.
    map.fire('idle');
    map.fire('idle');
    expect(onHover).toHaveBeenCalledTimes(1);
    expect(onHoverMove).toHaveBeenCalledTimes(1);
  });

  it('clears the hover when the feature under a stationary pointer goes away', () => {
    const { map, onHover } = setup();
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 7 }]);
    map.fire('mousemove', { point: { x: 5, y: 5 } });
    map.setRenderedFeatures([]);
    map.fire('idle');
    expect(onHover.mock.calls).toEqual([[7], [null]]);
    expect(map.getCanvas().style.cursor).toBe('');
  });

  it('does nothing while the pointer is outside the map', () => {
    const { map, onHover } = setup();
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 7 }]);
    // Never moved over the map.
    map.fire('idle');
    expect(map.queryCalls).toHaveLength(0);
    // Moved in, then out.
    map.fire('mousemove', { point: { x: 5, y: 5 } });
    map.fire('mouseout');
    const queries = map.queryCalls.length;
    map.fire('idle');
    expect(map.queryCalls).toHaveLength(queries);
    expect(onHover.mock.calls).toEqual([[7], [null]]);
  });

  it('removes its idle listener when detached', () => {
    const { map, detach } = setup();
    expect(map.listenerCount('idle')).toBe(1);
    detach();
    expect(map.listenerCount('idle')).toBe(0);
  });
});
