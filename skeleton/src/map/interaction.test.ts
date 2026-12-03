import { describe, expect, it, vi } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import { attachMapInteraction } from './interaction';

// Validates: Requirements 1.1, 1.2, 2.1, 2.4, 3.7

const POINT = { x: 120, y: 80 };

describe('attachMapInteraction click', () => {
  it('selects a polygon feature on a visible fill layer', () => {
    const map = createFakeMap();
    map.addSource('areas', { type: 'geojson' });
    map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas' });
    // Integer id, as GeoJSON sources deliver it.
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 17, properties: { name: 'Zone A' } }]);
    const onSelect = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onSelect }));

    map.fire('click', { point: POINT });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(17);
    expect(map.queryCalls).toEqual([{ point: POINT, layers: ['area-fill'] }]);
  });

  it('selects a point feature on a visible circle layer', () => {
    const map = createFakeMap();
    map.addSource('spots', { type: 'geojson' });
    map.addLayer({ id: 'spot-circle', type: 'circle', source: 'spots' });
    map.setRenderedFeatures([{ layerId: 'spot-circle', id: 4, properties: { name: 'Spot B' } }]);
    const onSelect = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['spot-circle'], onSelect }));

    map.fire('click', { point: POINT });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(4);
  });
});

// Preservation (observed on the unchanged logic). Validates: Requirements 3.5, 3.7, 3.8

function mapWithTwoLayers() {
  const map = createFakeMap();
  map.addSource('areas', { type: 'geojson' });
  map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas' });
  map.addLayer({ id: 'area-line', type: 'line', source: 'areas' });
  return map;
}

describe('preservation: click on a visible layer (3.7)', () => {
  it('reports exactly one id even when several layers return the same feature', () => {
    const map = mapWithTwoLayers();
    map.setRenderedFeatures([
      { layerId: 'area-fill', id: 17 },
      { layerId: 'area-line', id: 17 },
    ]);
    const onSelect = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill', 'area-line'], onSelect }));

    map.fire('click', { point: POINT });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(17);
  });

  it('reports the topmost feature when different features overlap', () => {
    const map = mapWithTwoLayers();
    map.setRenderedFeatures([
      { layerId: 'area-fill', id: 3 },
      { layerId: 'area-line', id: 9 },
    ]);
    const onSelect = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill', 'area-line'], onSelect }));

    map.fire('click', { point: POINT });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(3);
  });

  it('accepts feature id 0 and falls back to properties.id', () => {
    const map = mapWithTwoLayers();
    const onSelect = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onSelect }));

    map.setRenderedFeatures([{ layerId: 'area-fill', id: 0 }]);
    map.fire('click', { point: POINT });
    map.setRenderedFeatures([{ layerId: 'area-fill', properties: { id: 'zone-9' } }]);
    map.fire('click', { point: POINT });

    expect(onSelect.mock.calls).toEqual([[0], ['zone-9']]);
  });
});

describe('preservation: hover reporting (3.8)', () => {
  it('reports only when the hovered id changes', () => {
    const map = mapWithTwoLayers();
    const onHover = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onHover }));

    const moveOver = (id: number | null): void => {
      map.setRenderedFeatures(id === null ? [] : [{ layerId: 'area-fill', id }]);
      map.fire('mousemove', { point: POINT });
    };
    moveOver(null);
    moveOver(5);
    moveOver(5);
    moveOver(8);
    moveOver(8);
    moveOver(null);
    moveOver(null);

    expect(onHover.mock.calls).toEqual([[5], [8], [null]]);
  });

  it('reports null once on mouseout, and only when something was hovered', () => {
    const map = mapWithTwoLayers();
    const onHover = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onHover }));

    map.fire('mouseout');
    expect(onHover).not.toHaveBeenCalled();

    map.setRenderedFeatures([{ layerId: 'area-fill', id: 5 }]);
    map.fire('mousemove', { point: POINT });
    map.fire('mouseout');
    map.fire('mouseout');

    expect(onHover.mock.calls).toEqual([[5], [null]]);
  });
});

describe('preservation: no interactive layers (3.5)', () => {
  const cases: Array<[string, readonly string[] | undefined]> = [
    ['undefined ids', undefined],
    ['empty ids', []],
    ['ids that are not on the map', ['missing-layer']],
  ];

  it.each(cases)('click, mousemove and mouseout do nothing with %s', (_name, ids) => {
    const map = createFakeMap();
    map.setRenderedFeatures([{ layerId: 'missing-layer', id: 1 }]);
    const onSelect = vi.fn();
    const onHover = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ids, onSelect, onHover }));

    expect(() => {
      map.fire('click', { point: POINT });
      map.fire('mousemove', { point: POINT });
      map.fire('mouseout');
    }).not.toThrow();

    expect(onSelect).not.toHaveBeenCalled();
    expect(onHover).not.toHaveBeenCalled();
    expect(map.queryCalls).toEqual([]);
  });

  it('works with no handlers at all', () => {
    const map = mapWithTwoLayers();
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 1 }]);
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'] }));

    expect(() => {
      map.fire('click', { point: POINT });
      map.fire('mousemove', { point: POINT });
      map.fire('mouseout');
    }).not.toThrow();
  });
});

// Failing-first tests, written before the fix.
// Validates: Requirements 1.3, 1.5, 1.6, 2.2, 2.5, 2.6

function mapWithVisibleLayer() {
  const map = createFakeMap();
  map.addSource('areas', { type: 'geojson' });
  map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas' });
  return map;
}

describe('hover cursor (1.3, 2.2)', () => {
  it("sets the canvas cursor to 'pointer' over a feature and resets it off a feature", () => {
    const map = mapWithVisibleLayer();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'] }));
    expect(map.getCanvas().style.cursor).toBe('');

    map.setRenderedFeatures([{ layerId: 'area-fill', id: 5 }]);
    map.fire('mousemove', { point: POINT });
    expect(map.getCanvas().style.cursor).toBe('pointer');

    map.setRenderedFeatures([]);
    map.fire('mousemove', { point: POINT });
    expect(map.getCanvas().style.cursor).toBe('');
  });

  it('keeps the pointer cursor while moving from one feature to another', () => {
    const map = mapWithVisibleLayer();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'] }));

    map.setRenderedFeatures([{ layerId: 'area-fill', id: 5 }]);
    map.fire('mousemove', { point: POINT });
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 8 }]);
    map.fire('mousemove', { point: POINT });

    expect(map.getCanvas().style.cursor).toBe('pointer');
  });

  it("resets the cursor to '' on mouseout", () => {
    const map = mapWithVisibleLayer();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'] }));

    map.setRenderedFeatures([{ layerId: 'area-fill', id: 5 }]);
    map.fire('mousemove', { point: POINT });
    expect(map.getCanvas().style.cursor).toBe('pointer');
    map.fire('mouseout');

    expect(map.getCanvas().style.cursor).toBe('');
  });

  it('does not show the pointer cursor over a feature that only a hidden layer draws', () => {
    const map = createFakeMap();
    map.addSource('areas', { type: 'geojson' });
    map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas', layout: { visibility: 'none' } });
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 5 }]);
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'] }));

    map.fire('mousemove', { point: POINT });

    expect(map.getCanvas().style.cursor).toBe('');
  });
});

describe('click on empty map (1.5, 2.5, 2.6)', () => {
  it('calls onClear once and onSelect never when no feature is under the point', () => {
    const map = mapWithVisibleLayer();
    map.setRenderedFeatures([]);
    const onSelect = vi.fn();
    const onClear = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onSelect, onClear }));

    map.fire('click', { point: POINT });

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('calls onClear once when the only layer under the point is hidden', () => {
    const map = createFakeMap();
    map.addSource('areas', { type: 'geojson' });
    map.addLayer({ id: 'area-fill', type: 'fill', source: 'areas', layout: { visibility: 'none' } });
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 17 }]);
    const onSelect = vi.fn();
    const onClear = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onSelect, onClear }));

    map.fire('click', { point: POINT });

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('does not call onClear when a visible feature is clicked', () => {
    const map = mapWithVisibleLayer();
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 17 }]);
    const onSelect = vi.fn();
    const onClear = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ['area-fill'], onSelect, onClear }));

    map.fire('click', { point: POINT });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onClear).not.toHaveBeenCalled();
  });
});

describe('several layers on one source (1.6, 2.6)', () => {
  function mapWithFiveLayers() {
    const map = createFakeMap();
    map.addSource('areas', { type: 'geojson' });
    map.addLayer({ id: 'layer-a', type: 'fill', source: 'areas' });
    for (const id of ['layer-b', 'layer-c', 'layer-d', 'layer-e']) {
      map.addLayer({ id, type: 'fill', source: 'areas', layout: { visibility: 'none' } });
    }
    // The engine answers for every layer it is asked about, and ignores the `layers` option.
    map.ignoreLayersOption = true;
    return map;
  }
  const ALL_IDS = ['layer-a', 'layer-b', 'layer-c', 'layer-d', 'layer-e'];

  it('queries only the visible layer and reports a shared feature once', () => {
    const map = mapWithFiveLayers();
    map.setRenderedFeatures(ALL_IDS.map((layerId) => ({ layerId, id: 17 })));
    const onSelect = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ALL_IDS, onSelect }));

    map.fire('click', { point: POINT });

    expect(map.queryCalls).toHaveLength(1);
    expect(map.queryCalls[0]?.layers).toEqual(['layer-a']);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(17);
  });

  it('ignores a feature from a hidden layer that sits above the visible one', () => {
    const map = mapWithFiveLayers();
    map.setRenderedFeatures([
      { layerId: 'layer-e', id: 99 },
      { layerId: 'layer-a', id: 17 },
    ]);
    const onSelect = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ALL_IDS, onSelect }));

    map.fire('click', { point: POINT });

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(17);
  });

  it('does not report a hover id from a hidden layer', () => {
    const map = mapWithFiveLayers();
    map.setRenderedFeatures([{ layerId: 'layer-c', id: 99 }]);
    const onHover = vi.fn();
    attachMapInteraction(map, () => ({ interactiveLayerIds: ALL_IDS, onHover }));

    map.fire('mousemove', { point: POINT });

    expect(onHover).not.toHaveBeenCalled();
  });
});

describe('detach and latest handlers', () => {
  it('removes the click, mousemove and mouseout listeners on detach', () => {
    const map = mapWithVisibleLayer();
    map.setRenderedFeatures([{ layerId: 'area-fill', id: 5 }]);
    const onSelect = vi.fn();
    const onHover = vi.fn();
    const onClear = vi.fn();

    const detach = attachMapInteraction(map, () => ({
      interactiveLayerIds: ['area-fill'],
      onSelect,
      onHover,
      onClear,
    }));
    for (const type of ['click', 'mousemove', 'mouseout']) {
      expect(map.listenerCount(type)).toBe(1);
    }

    detach();

    for (const type of ['click', 'mousemove', 'mouseout']) {
      expect(map.listenerCount(type)).toBe(0);
    }
    map.fire('click', { point: POINT });
    map.fire('mousemove', { point: POINT });
    map.fire('mouseout');
    expect(onSelect).not.toHaveBeenCalled();
    expect(onHover).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
  });

  it('reads the latest handlers and layer ids at event time', () => {
    const map = mapWithVisibleLayer();
    map.addLayer({ id: 'area-line', type: 'line', source: 'areas' });
    map.setRenderedFeatures([
      { layerId: 'area-fill', id: 1 },
      { layerId: 'area-line', id: 2 },
    ]);
    const first = vi.fn();
    const second = vi.fn();
    let current: { interactiveLayerIds: string[]; onSelect: (id: string | number) => void } = {
      interactiveLayerIds: ['area-fill'],
      onSelect: first,
    };
    attachMapInteraction(map, () => current);

    map.fire('click', { point: POINT });
    current = { interactiveLayerIds: ['area-line'], onSelect: second };
    map.fire('click', { point: POINT });

    expect(first.mock.calls).toEqual([[1]]);
    expect(second.mock.calls).toEqual([[2]]);
  });
});
