import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LoadResult } from '../adapters/index';
import type { AreaQuery } from '../area/index';
import {
  createLayersRig,
  LAYERS_SOURCE_ID,
  layersFixtureData,
  newSelectionOutline,
} from '../testing/light-mode-layers';
import { createFakeMap } from '../testing/fake-map';
import { drawAreaOutline, mountAllLayers, OUTLINE_ID } from '../ui/mount-plan';
import { lightTokens, mergeTokens, nightMapTokens } from '../ui/tokens';
import {
  attachBasemapOverrides,
  BASEMAP_ATTRIBUTION,
  mergeAttributions,
  overridesFor,
  styleUrlFor,
} from './basemap-style';

// Feature: ui-polish, task 2.2. **Validates: Requirements 2.6, 2.8, 5.1, 5.2, 5.3, 5.4, 5.5, 5.7**

const results = [{ adapterId: LAYERS_SOURCE_ID, data: layersFixtureData }] as unknown as readonly LoadResult<
  Record<string, unknown>
>[];
const specs = [{ id: 'alpha' }, { id: 'beta' }, { id: 'gamma' }].map((s) => ({
  ...s,
  visibleByDefault: undefined,
}));
const BASE = [
  { id: 'bg', type: 'background' },
  { id: 'road', type: 'line' },
  { id: 'labels-a', type: 'symbol' },
  { id: 'labels-b', type: 'symbol' },
];
const asMap = (m: unknown): MapLibreMap => m as MapLibreMap;
const radius: AreaQuery = { kind: 'radius', center: [0, 10], radius: 5, unit: 'km' };

function deps(rig: ReturnType<typeof createLayersRig>) {
  return {
    results,
    layerRegistry: rig.registry,
    selectionOutline: newSelectionOutline(),
    activeLayerId: null,
    selectedId: null,
  };
}

describe('layer insertion order', () => {
  it('puts fill layers and selection outlines below the first label layer, and the area outline above every basemap layer', () => {
    const rig = createLayersRig(specs);
    rig.map.setBaseLayers(BASE);
    mountAllLayers(rig.asMap, deps(rig));
    drawAreaOutline(rig.asMap, radius, '#ff0000');

    const ids = rig.map.layerIds();
    const label = ids.indexOf('labels-a');
    const belowLabels = ['alpha', 'beta', 'gamma', ...ids.filter((i) => i.startsWith('cl-selected-'))];
    expect(belowLabels).toHaveLength(6); // 3 fill layers + halo, line, circle
    for (const id of belowLabels) expect(ids.indexOf(id)).toBeLessThan(label);
    // The area outline is a data-top layer: above the basemap labels too.
    expect(ids.indexOf(OUTLINE_ID)).toBeGreaterThan(ids.indexOf('labels-b'));
    // Base layers keep their order and stay contiguous at the edges.
    expect(ids.slice(0, 2)).toEqual(['bg', 'road']);
    expect(ids.slice(-3)).toEqual(['labels-a', 'labels-b', OUTLINE_ID]);
  });

  it('keeps registration order for data layers', () => {
    const rig = createLayersRig(specs);
    rig.map.setBaseLayers(BASE);
    mountAllLayers(rig.asMap, deps(rig));
    const ids = rig.map.layerIds();
    expect(ids.indexOf('alpha')).toBeLessThan(ids.indexOf('beta'));
    expect(ids.indexOf('beta')).toBeLessThan(ids.indexOf('gamma'));
  });

  it('keeps selection outlines above the fill layers and the area outline above the labels, whichever is drawn last', () => {
    const outlineFirst = createLayersRig(specs);
    outlineFirst.map.setBaseLayers(BASE);
    drawAreaOutline(outlineFirst.asMap, radius, '#ff0000');
    mountAllLayers(outlineFirst.asMap, deps(outlineFirst));

    const outlineLast = createLayersRig(specs);
    outlineLast.map.setBaseLayers(BASE);
    mountAllLayers(outlineLast.asMap, deps(outlineLast));
    drawAreaOutline(outlineLast.asMap, radius, '#ff0000');

    for (const rig of [outlineFirst, outlineLast]) {
      const ids = rig.map.layerIds();
      const selected = ids.filter((i) => i.startsWith('cl-selected-'));
      expect(selected).toHaveLength(3); // halo, line, circle
      for (const id of selected) {
        for (const other of ['alpha', 'beta', 'gamma']) {
          expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf(other));
        }
        expect(ids.indexOf(id)).toBeLessThan(ids.indexOf('labels-a'));
      }
      expect(ids.indexOf(OUTLINE_ID)).toBeGreaterThan(ids.indexOf('labels-b'));
    }
    expect(outlineFirst.map.layerIds()).toEqual(outlineLast.map.layerIds());
  });

  it('goes on top of the stack when the style has no label layer', () => {
    const rig = createLayersRig(specs);
    rig.map.setBaseLayers([{ id: 'bg', type: 'background' }]);
    mountAllLayers(rig.asMap, deps(rig));
    expect(rig.map.layerIds().slice(0, 4)).toEqual(['bg', 'alpha', 'beta', 'gamma']);
  });

  it('re-mounts once per style.load with the same order and no duplicate ids', () => {
    const rig = createLayersRig(specs);
    rig.map.setBaseLayers(BASE);
    const mount = (): void => {
      mountAllLayers(rig.asMap, deps(rig));
      drawAreaOutline(rig.asMap, radius, '#ff0000');
    };
    mount();
    const first = rig.map.layerIds();
    rig.map.on('style.load', mount);
    for (let i = 0; i < 3; i++) rig.map.resetStyle();
    const after = rig.map.layerIds();
    expect(new Set(after).size).toBe(after.length);
    expect(after).toEqual(first);
    for (const id of rig.ids) expect(rig.addLayerCalls.get(id)).toBe(4);
  });
});

describe('basemap style wiring', () => {
  it('reads style URLs from merged tokens, so an app override reaches the map', () => {
    const merged = mergeTokens(lightTokens, { basemap: { lightStyleUrl: 'https://example.test/light.json' } });
    expect(styleUrlFor(merged, 'light')).toBe('https://example.test/light.json');
    expect(styleUrlFor(merged, 'night')).toBe(lightTokens.basemap.nightStyleUrl);
    expect(styleUrlFor(nightMapTokens, 'night')).toBe(nightMapTokens.basemap.nightStyleUrl);
  });

  it('applies the current overrides on every style.load, following a theme switch', () => {
    const map = createFakeMap();
    map.setBaseLayers([{ id: 'water', type: 'fill', paint: { 'fill-color': '#000000' } }]);
    const light = mergeTokens(lightTokens, { basemapOverrides: { light: { water: { 'fill-color': '#111111' } } } });
    const night = mergeTokens(nightMapTokens, { basemapOverrides: { night: { water: { 'fill-color': '#222222' } } } });
    let current = { tokens: light, theme: 'light' as 'light' | 'night' };
    const detach = attachBasemapOverrides(asMap(map), () => overridesFor(current.tokens, current.theme));

    map.resetStyle();
    expect(map.getPaintProperty('water', 'fill-color')).toBe('#111111');

    current = { tokens: night, theme: 'night' };
    map.resetStyle();
    expect(map.getPaintProperty('water', 'fill-color')).toBe('#222222');
    expect(map.paintCalls.filter((c) => c.layerId === 'water')).toHaveLength(2);

    detach();
    expect(map.listenerCount('style.load')).toBe(0);
  });

  it('skips overrides for layers the style lacks, without throwing', () => {
    const map = createFakeMap();
    const onError = vi.fn();
    map.on('error', onError);
    attachBasemapOverrides(asMap(map), () => ({ ghost: { 'fill-color': '#ffffff' } }));
    expect(() => map.resetStyle()).not.toThrow();
    expect(map.paintCalls).toEqual([]);
  });

  it('keeps basemap credits and every adapter credit, without duplicates', () => {
    const merged = mergeAttributions(['City data', 'OpenFreeMap', 'Other data']);
    expect(merged).toEqual([...BASEMAP_ATTRIBUTION, 'City data', 'Other data']);
    expect(mergeAttributions([])).toEqual([...BASEMAP_ATTRIBUTION]);
  });

  it('colors the style-error banner from the danger, surface and text tokens', () => {
    const css = readFileSync(new URL('./map-shell.css', import.meta.url), 'utf8');
    const rule = /\.cl-map-style-error\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toContain('var(--cl-color-danger)');
    expect(rule).toContain('var(--cl-color-surface)');
    expect(rule).toContain('var(--cl-color-text)');
    const source = readFileSync(new URL('./MapShell.tsx', import.meta.url), 'utf8');
    expect(source).not.toMatch(/style=\{\{/);
    expect(source).toContain('applyTokens(');
  });
});
