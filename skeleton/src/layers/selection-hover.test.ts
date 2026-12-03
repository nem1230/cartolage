import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { lightTokens } from '../ui/tokens';
import { HOVER_LAYER_PREFIX, SELECTION_LAYER_PREFIX, createSelectionOutline } from './selection';
// Validates: Requirements 7.10
const SOURCE = 'areas';
const data: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 1, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } },
    { type: 'Feature', id: 2, properties: {}, geometry: { type: 'Point', coordinates: [1, 1] } },
  ],
};
const asMap = (m: FakeMap): MapLibreMap => m as unknown as MapLibreMap;
function setup() {
  const map = createFakeMap();
  map.addSource(SOURCE, { type: 'geojson', data });
  const outline = createSelectionOutline(lightTokens);
  outline.mount(asMap(map), SOURCE, data);
  const hoveredKeys = (): string[] =>
    Object.entries(map.featureStates())
      .filter(([, state]) => state['hovered'] === true)
      .map(([key]) => key);
  return { map, outline, hoveredKeys };
}
describe('selection outline hover', () => {
  it('marks one hovered feature at a time and clears with null', () => {
    const { map, outline, hoveredKeys } = setup();
    outline.hover(asMap(map), '1');
    expect(hoveredKeys()).toEqual([`${SOURCE}:1`]);
    outline.hover(asMap(map), '2');
    expect(hoveredKeys()).toEqual([`${SOURCE}:2`]);
    outline.hover(asMap(map), null);
    expect(hoveredKeys()).toEqual([]);
  });
  it('adds the hover layers at mount, once, below the selection layers', () => {
    const { map, outline } = setup();
    const atMount = map.layerIds();
    const order = atMount;
    const hover = order.filter((id) => id.startsWith(HOVER_LAYER_PREFIX));
    expect(hover).toHaveLength(2);
    const firstSelection = order.findIndex((id) => id.startsWith(SELECTION_LAYER_PREFIX));
    for (const id of hover) expect(order.indexOf(id)).toBeLessThan(firstSelection);
    // Mounting again adds nothing.
    outline.mount(asMap(map), SOURCE, data);
    expect(map.layerIds()).toEqual(atMount);
  });
  it('hovering and selecting only set feature-state: no layer is added, no source is added, no data is set', () => {
    const { map, outline } = setup();
    const spies = { addLayer: vi.spyOn(map, 'addLayer'), addSource: vi.spyOn(map, 'addSource'), moveLayer: vi.spyOn(map, 'moveLayer') };
    const source = map.getSource(SOURCE) as unknown as { setData?: (d: unknown) => void } | undefined;
    const setData = vi.fn();
    if (source !== undefined) source.setData = setData;
    for (const id of ['1', '2', null, '1', '2']) {
      outline.hover(asMap(map), id);
      outline.select(asMap(map), id);
    }
    expect(spies.addLayer).not.toHaveBeenCalled();
    expect(spies.addSource).not.toHaveBeenCalled();
    expect(spies.moveLayer).not.toHaveBeenCalled();
    expect(setData).not.toHaveBeenCalled();
  });
  it('paints hover differently from selected, and only while the feature is not selected', () => {
    const { map, outline } = setup();
    outline.hover(asMap(map), '1');
    const line = map.getLayer(`${HOVER_LAYER_PREFIX}line:${SOURCE}`)?.paint ?? {};
    const selectedLine = map.getLayer(`${SELECTION_LAYER_PREFIX}line:${SOURCE}`)?.paint ?? {};
    expect(line['line-color']).not.toBe(selectedLine['line-color']);
    const width = line['line-width'] as [string, unknown[], number, number];
    expect(width[2]).toBeLessThan(3);
    expect(width[3]).toBe(0);
    const cond = JSON.stringify(width[1]);
    expect(cond).toContain('hovered');
    expect(cond).toContain('selected');
    expect(cond).toContain('"!"');
  });
  it('ignores unknown ids and a missing source without throwing', () => {
    const { map, outline, hoveredKeys } = setup();
    expect(() => outline.hover(asMap(map), 'nope')).not.toThrow();
    expect(hoveredKeys()).toEqual([]);
    const bare = createFakeMap();
    expect(() => createSelectionOutline(lightTokens).hover(asMap(bare), '1')).not.toThrow();
  });
  it('does not change the selected state', () => {
    const { map, outline } = setup();
    outline.select(asMap(map), '1');
    outline.hover(asMap(map), '1');
    expect(map.getFeatureState({ source: SOURCE, id: 1 })).toMatchObject({ selected: true, hovered: true });
  });
});
