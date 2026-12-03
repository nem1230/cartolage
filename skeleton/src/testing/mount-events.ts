/**
 * Generator and driver for random map-event sequences against the mount logic.
 * The driver wires the mount logic the way AppShell does (a mount scheduler that re-runs when
 * data arrives, a pick scheduler that re-runs when the active layer changes), or wires the
 * pre-fix gating (`mount-gating.legacy`) for comparison. Ids and geometry are invented.
 */
import fc from 'fast-check';
import type { LoadResult } from '../adapters/index';
import { applyActiveLayer, resolveActiveLayerId } from '../layers/active-layer';
import { createMountScheduler, isStyleNotReadyError } from '../map/mount-scheduler';
import type { MountScheduler, MountSchedulerMap } from '../map/mount-scheduler';
import { mountAllLayers } from '../ui/mount-plan';
import { legacyApplyPickedLayerEffect, legacyMountEffect } from '../ui/mount-gating.legacy';
import type { LegacyMountState } from '../ui/mount-gating.legacy';
import { createLayersRig, LAYERS_SOURCE_ID, layersFixtureData, newSelectionOutline } from './light-mode-layers';
import type { LayersRig, RegisteredLayerSpec } from './light-mode-layers';

export type MountEvent =
  | { kind: 'style.load' }
  | { kind: 'styledata' }
  | { kind: 'sourcedata' }
  | { kind: 'idle' }
  | { kind: 'setStyleLoaded'; loaded: boolean }
  | { kind: 'resetStyle' }
  | { kind: 'deliverData' }
  | { kind: 'pick'; index: number };

const baseEventArb: fc.Arbitrary<MountEvent> = fc.oneof(
  fc.constantFrom<MountEvent>(
    { kind: 'style.load' },
    { kind: 'styledata' },
    { kind: 'sourcedata' },
    { kind: 'idle' },
    { kind: 'resetStyle' },
    { kind: 'deliverData' },
  ),
  fc.boolean().map((loaded): MountEvent => ({ kind: 'setStyleLoaded', loaded })),
  fc.nat({ max: 20 }).map((index): MountEvent => ({ kind: 'pick', index })),
);

/** Random sequences of map and data events, including loading-state flips. */
export const mountEventSequenceArb: fc.Arbitrary<MountEvent[]> = fc.array(baseEventArb, { maxLength: 20 });

/** Same events, but `isStyleLoaded()` never goes false. */
export const loadedMountEventSequenceArb: fc.Arbitrary<MountEvent[]> = fc.array(
  baseEventArb.filter((e) => !(e.kind === 'setStyleLoaded' && !e.loaded)),
  { maxLength: 20 },
);

export type MountStrategy = 'scheduler' | 'legacy';

export interface MountDriver {
  rig: LayersRig;
  apply(event: MountEvent): void;
  dispose(): void;
  dataDelivered(): boolean;
  /** The id the shell should show: last pick, else the resolved default. */
  expectedActiveId(): string | null;
  /** Visible data layers that exist on the map now. */
  visibleDataLayers(): string[];
  /** Successful `addLayer` counts keyed `generation:id`. */
  successfulAdds: Map<string, number>;
}

/** Wraps an action so MapLibre's not-ready error becomes `false` (retry), like AppShell. */
const guarded = (action: () => void) => (): boolean => {
  try {
    action();
    return true;
  } catch (e) {
    if (isStyleNotReadyError(e)) return false;
    throw e;
  }
};

export function createMountDriver(specs: readonly RegisteredLayerSpec[], strategy: MountStrategy): MountDriver {
  const rig = createLayersRig(specs);
  const { map, asMap, registry } = rig;
  map.strictStyleLoading = strategy === 'scheduler';
  const selectionOutline = newSelectionOutline();

  let generation = 0;
  const successfulAdds = new Map<string, number>();
  const innerAddLayer = map.addLayer.bind(map);
  map.addLayer = (spec, beforeId) => {
    const out = innerAddLayer(spec, beforeId);
    const key = `${generation}:${spec.id}`;
    successfulAdds.set(key, (successfulAdds.get(key) ?? 0) + 1);
    return out;
  };

  let delivered = false;
  let activeLayerId: string | null = null;
  const loadResults = (): readonly LoadResult<Record<string, unknown>>[] =>
    delivered
      ? ([{ adapterId: LAYERS_SOURCE_ID, data: layersFixtureData }] as unknown as readonly LoadResult<
          Record<string, unknown>
        >[])
      : [];

  let mountSched: MountScheduler | undefined;
  let pickSched: MountScheduler | undefined;
  let legacyStop: (() => void) | undefined;
  const legacyState = (): LegacyMountState => ({
    results: delivered ? [{ adapterId: LAYERS_SOURCE_ID, data: layersFixtureData }] : [],
    layerRegistry: registry,
    selectionOutline,
    activeLayerId,
    selectedId: null,
  });

  const startMount = (): void => {
    if (strategy === 'legacy') {
      legacyStop?.();
      legacyStop = legacyMountEffect(asMap, legacyState);
      return;
    }
    mountSched?.dispose();
    mountSched = createMountScheduler(
      map as unknown as MountSchedulerMap,
      guarded(() =>
        mountAllLayers(asMap, {
          results: loadResults(),
          layerRegistry: registry,
          selectionOutline,
          activeLayerId,
          selectedId: null,
        }),
      ),
    );
    mountSched.run();
  };
  const startPick = (): void => {
    if (strategy === 'legacy') {
      legacyApplyPickedLayerEffect(asMap, registry, activeLayerId);
      return;
    }
    pickSched?.dispose();
    pickSched = createMountScheduler(
      map as unknown as MountSchedulerMap,
      guarded(() => applyActiveLayer(asMap, registry, resolveActiveLayerId(registry.list(), activeLayerId))),
    );
    pickSched.run();
  };

  startMount();
  startPick();

  return {
    rig,
    successfulAdds,
    apply(e) {
      switch (e.kind) {
        case 'setStyleLoaded':
          map.setStyleLoaded(e.loaded);
          break;
        case 'resetStyle':
          generation++;
          map.resetStyle();
          break;
        case 'deliverData':
          delivered = true;
          startMount();
          break;
        case 'pick':
          activeLayerId = rig.ids[e.index % rig.ids.length] as string;
          startPick();
          break;
        default:
          map.fire(e.kind, { type: e.kind });
      }
    },
    dispose() {
      mountSched?.dispose();
      pickSched?.dispose();
      legacyStop?.();
    },
    dataDelivered: () => delivered,
    expectedActiveId: () => resolveActiveLayerId(registry.list(), activeLayerId),
    visibleDataLayers: () =>
      rig.ids.filter((id) => map.getLayer(id) !== undefined && map.getLayoutProperty(id, 'visibility') !== 'none'),
  };
}
