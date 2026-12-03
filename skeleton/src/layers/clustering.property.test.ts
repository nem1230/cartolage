import type { Map as MapLibreMap } from 'maplibre-gl';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LngLat } from '../area';
import { ornamentImageId } from '../map/raster';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { layerDefSetArb, pointCollection, pointSetArb } from '../testing/ui-polish';
import { contrastRatio } from '../ui/contrast';
import { lightTokens, nightMapTokens } from '../ui/tokens';
import type { DesignTokens } from '../ui/tokens';
import { clusterCountLayerId, clusterLayerId } from './points';
import { createLayerRegistry } from './registry';
import type { LayerDef, PointsClusterOption } from './types';

// Feature: ui-polish, Property 11: Clustering partitions the points exactly
// **Validates: Requirements 11.7**
// Also covers the source and layer contract behind 11.4 and 11.9: the source receives exactly the
// cluster options, marker and count layers go below labels once, and no `cluster` means no change.

const RUNS = { numRuns: 100 } as const;
const SOURCE = 'src';
const LABELS = 'place-labels';

const asMap = (map: FakeMap): MapLibreMap => map as unknown as MapLibreMap;

function newMap(): FakeMap {
  const map = createFakeMap();
  map.setBaseLayers([
    { id: 'bg', type: 'background' },
    { id: LABELS, type: 'symbol' },
  ]);
  return map;
}

const clusterArb: fc.Arbitrary<PointsClusterOption> = fc.record({
  maxZoom: fc.integer({ min: 0, max: 24 }),
  radiusPx: fc.integer({ min: 1, max: 200 }),
});

const tokensArb: fc.Arbitrary<DesignTokens> = fc.constantFrom(lightTokens, nightMapTokens);

const clusteredDef = (cluster: PointsClusterOption): LayerDef => ({
  id: 'pts',
  source: SOURCE,
  type: 'points',
  legend: { title: 'Points' },
  cluster,
});

interface ModelResult {
  /** Point count of every Cluster, with the ids it holds. */
  clusters: number[][];
  /** Ids drawn as individual points. */
  singles: number[];
}

const TILE_PX = 512;
const MAX_MERCATOR_LAT = 85.0511287798;

/**
 * Mocked cluster source: grouping on a pixel grid of `radiusPx` cells at `zoom`. Points sharing a cell
 * form a Cluster when there are at least two; above `maxZoom` nothing is clustered. It is driven only by
 * what the registry gave the source, so a source that dropped, duplicated or altered points would fail.
 */
function clusterModel(
  points: readonly { id: number; coordinates: LngLat }[],
  options: { maxZoom: number; radiusPx: number },
  zoom: number,
): ModelResult {
  if (zoom > options.maxZoom) return { clusters: [], singles: points.map((p) => p.id) };
  const worldPx = TILE_PX * 2 ** zoom;
  const cells = new Map<string, number[]>();
  for (const { id, coordinates } of points) {
    const [lng, lat] = coordinates;
    const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
    const x = ((lng + 180) / 360) * worldPx;
    const sin = Math.sin((clampedLat * Math.PI) / 180);
    const y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * worldPx;
    const key = `${Math.floor(x / options.radiusPx)}:${Math.floor(y / options.radiusPx)}`;
    const cell = cells.get(key);
    if (cell) cell.push(id);
    else cells.set(key, [id]);
  }
  const clusters: number[][] = [];
  const singles: number[] = [];
  for (const ids of cells.values()) {
    if (ids.length >= 2) clusters.push(ids);
    else singles.push(...ids);
  }
  return { clusters, singles };
}

/** The points a GeoJSON source holds, read back from the fake map. */
function sourcePoints(map: FakeMap): { id: number; coordinates: LngLat }[] {
  const data = map.getSource(SOURCE)?.data as GeoJSON.FeatureCollection<GeoJSON.Point>;
  return data.features.map((f) => ({ id: f.id as number, coordinates: f.geometry.coordinates as LngLat }));
}

describe('Property 11: clustering partitions the points exactly', () => {
  it('hands the source every input point once and the exact cluster options, and every point lands in one Cluster or alone', () => {
    fc.assert(
      fc.property(
        pointSetArb(),
        clusterArb,
        fc.array(fc.integer({ min: 0, max: 24 }), { minLength: 1, maxLength: 6 }),
        tokensArb,
        (points, cluster, zooms, tokens) => {
          const map = newMap();
          const registry = createLayerRegistry(tokens);
          registry.register(clusteredDef(cluster));
          registry.mount(asMap(map), SOURCE, pointCollection(points));

          const source = map.getSource(SOURCE);
          expect(source).toMatchObject({
            type: 'geojson',
            cluster: true,
            clusterMaxZoom: cluster.maxZoom,
            clusterRadius: cluster.radiusPx,
          });

          // The source holds each input point exactly once, unaltered.
          const held = sourcePoints(map);
          expect(held.map((p) => p.id).sort((a, b) => a - b)).toEqual(points.map((p) => p.id).sort((a, b) => a - b));
          expect(source?.data).toEqual(pointCollection(points));

          for (const zoom of zooms) {
            const { clusters, singles } = clusterModel(
              held,
              { maxZoom: source?.['clusterMaxZoom'] as number, radiusPx: source?.['clusterRadius'] as number },
              zoom,
            );
            const seen = [...clusters.flat(), ...singles].sort((a, b) => a - b);
            // Every point exactly once: counts add up and no id repeats or goes missing.
            const clusterTotal = clusters.reduce((sum, ids) => sum + ids.length, 0);
            expect(clusterTotal + singles.length).toBe(points.length);
            expect(seen).toEqual(points.map((p) => p.id).sort((a, b) => a - b));
            for (const ids of clusters) expect(ids.length).toBeGreaterThanOrEqual(2);
            if (zoom > cluster.maxZoom) expect(clusters).toEqual([]);
          }
        },
      ),
      RUNS,
    );
  });

  it('adds the cluster marker and count layers above the basemap labels, once, with stable ids and readable counts', () => {
    fc.assert(
      fc.property(
        pointSetArb(),
        clusterArb,
        tokensArb,
        fc.integer({ min: 1, max: 3 }),
        (points, cluster, tokens, extraMounts) => {
          const map = newMap();
          const registry = createLayerRegistry(tokens);
          registry.register(clusteredDef(cluster));
          const data = pointCollection(points);
          registry.mount(asMap(map), SOURCE, data);
          for (let i = 0; i < extraMounts; i++) registry.mount(asMap(map), SOURCE, data);

          const order = map.layerIds();
          const markerId = clusterLayerId('pts');
          const countId = clusterCountLayerId('pts');
          expect(markerId).toBe('pts__clusters');
          expect(countId).toBe('pts__cluster-count');
          expect(order).toEqual(['bg', LABELS, 'pts', markerId, countId]);
          expect(new Set(order).size).toBe(order.length);
          expect(map.getLayer('pts')?.filter).toEqual(['!', ['has', 'point_count']]);
          expect(registry.interactiveLayerIds()).toEqual(['pts', markerId]);

          // Plain circle marker: count text against the accent fill.
          const circleText = map.getLayer(countId)?.paint?.['text-color'] as string;
          expect(map.getLayer(markerId)?.paint?.['circle-color']).toBe(tokens.color.accent);
          expect(contrastRatio(circleText, tokens.color.accent)).toBeGreaterThanOrEqual(4.5);

          // Once the marker ornament exists the marker becomes a symbol; the count stays above it.
          map.addImage(ornamentImageId('light', 'clusterMarker'), {});
          map.fire('idle');
          const after = map.layerIds();
          expect(map.getLayer(markerId)?.type).toBe('symbol');
          expect(after).toEqual(['bg', LABELS, 'pts', markerId, countId]);
          const symbolText = map.getLayer(countId)?.paint?.['text-color'] as string;
          expect(contrastRatio(symbolText, tokens.color.text)).toBeGreaterThanOrEqual(4.5);
        },
      ),
      RUNS,
    );
  });

  it('adds no cluster source options and no extra layers when no layer asks for clustering', () => {
    fc.assert(
      fc.property(layerDefSetArb({ source: SOURCE }), pointSetArb(), tokensArb, (defs, points, tokens) => {
        const map = newMap();
        const registry = createLayerRegistry(tokens);
        for (const def of defs) registry.register(def);
        const data = pointCollection(points);
        registry.mount(asMap(map), SOURCE, data);
        registry.mount(asMap(map), SOURCE, data);

        expect(map.getSource(SOURCE)).toEqual({ type: 'geojson', data });
        // Fill layers sit below the basemap label; point layers are data-top, above it. Registration order holds in each group.
        const fills = defs.filter((d) => d.type !== 'points').map((d) => d.id);
        const pointIds = defs.filter((d) => d.type === 'points').map((d) => d.id);
        expect(map.layerIds()).toEqual(['bg', ...fills, LABELS, ...pointIds]);
        for (const def of defs) {
          expect(map.getLayer(clusterLayerId(def.id))).toBeUndefined();
          expect(map.getLayer(clusterCountLayerId(def.id))).toBeUndefined();
          expect(map.getLayer(def.id)).not.toHaveProperty('filter');
        }
        expect(registry.interactiveLayerIds()).toEqual(defs.map((d) => d.id));
      }),
      RUNS,
    );
  });
});
