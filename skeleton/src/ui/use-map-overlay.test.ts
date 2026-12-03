/**
 * `useMapOverlay` (task 8.2). The workspace has no DOM or Testing Library, so this file replaces
 * `useState`, `useMemo` and `useEffect` with a small in-memory runtime (slots per call, effects run
 * after each pass when their deps changed, cleanups run first). The hook body itself, the mounter,
 * the scheduler, `mountAllLayers` and the fake map are all real. Image rasterizing is replaced by a
 * registrar that adds an empty image, since there is no canvas here.
 *
 * **Validates: Requirements 18.7, 18.8, 22.4, 22.5**
 */
import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { createMountScheduler } from '../map/mount-scheduler';
import type { MountSchedulerMap } from '../map/mount-scheduler';
import type { MapOverlayBuilder, MapOverlaySpec } from '../map/overlay';
import type { ScoredItem } from '../scoring/index';
import { createLayersRig, LAYERS_SOURCE_ID, layersFixtureData, newSelectionOutline } from '../testing/light-mode-layers';
import type { LayersRig } from '../testing/light-mode-layers';
import { mountAllLayers } from './mount-plan';
import type { ShellTheme } from './store';
import { useMapOverlay } from './use-map-overlay';

interface Slot {
  value?: unknown;
  set?: (next: unknown) => void;
  deps?: readonly unknown[];
  cleanup?: (() => void) | undefined;
  ran?: boolean;
}
interface PendingEffect {
  slot: Slot;
  fn: () => void | (() => void);
  deps: readonly unknown[] | undefined;
}

const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  queue: [] as unknown[],
  dirty: false,
  rendering: false,
  rerender: (() => undefined) as () => void,
}));

const reg = vi.hoisted(() => {
  interface ImageHost {
    hasImage(id: string): boolean;
    addImage(id: string, data: unknown, options?: Record<string, unknown>): unknown;
  }
  const ensured: string[][] = [];
  const registrar = {
    ensure(map: ImageHost, items: readonly { id: string }[]): Promise<void> {
      ensured.push(items.map((i) => i.id));
      for (const i of items) if (!map.hasImage(i.id)) map.addImage(i.id, {}, { pixelRatio: 2 });
      return Promise.resolve();
    },
    release(): void {},
  };
  return { ensured, registrar };
});

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const same = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined): boolean =>
    a !== undefined && b !== undefined && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const slotAt = (): Slot => {
    const i = rt.cursor++;
    const existing = rt.slots[i] as Slot | undefined;
    if (existing !== undefined) return existing;
    const created: Slot = {};
    rt.slots[i] = created;
    return created;
  };
  return {
    ...actual,
    useState: ((initial: unknown) => {
      const slot = slotAt();
      if (slot.set === undefined) {
        slot.value = typeof initial === 'function' ? (initial as () => unknown)() : initial;
        slot.set = (next) => {
          const value = typeof next === 'function' ? (next as (v: unknown) => unknown)(slot.value) : next;
          if (Object.is(value, slot.value)) return;
          slot.value = value;
          rt.dirty = true;
          if (!rt.rendering) rt.rerender();
        };
      }
      return [slot.value, slot.set];
    }) as unknown as typeof actual.useState,
    useMemo: ((fn: () => unknown, deps: readonly unknown[]) => {
      const slot = slotAt();
      if (slot.ran !== true || !same(slot.deps, deps)) {
        slot.value = fn();
        slot.deps = deps;
        slot.ran = true;
      }
      return slot.value;
    }) as unknown as typeof actual.useMemo,
    useEffect: ((fn: () => void | (() => void), deps?: readonly unknown[]) => {
      const slot = slotAt();
      if (slot.ran !== true || !same(slot.deps, deps)) rt.queue.push({ slot, fn, deps } satisfies PendingEffect);
    }) as unknown as typeof actual.useEffect,
  };
});

vi.mock('../map/index', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../map/index')>();
  return {
    ...actual,
    createMapOverlayMounter: () => actual.createMapOverlayMounter(reg.registrar as never),
  };
});

type Builder = MapOverlayBuilder<unknown>;
interface HookArgs {
  map: MapLibreMap | null;
  builder: Builder | undefined;
  theme: ShellTheme;
  items: ScoredItem<unknown>[];
}

const COLORS = { color: '#111111', accentColor: '#cc5500' };

/** Renders `useMapOverlay` into the in-memory runtime. */
function renderOverlayHook(initial: HookArgs) {
  rt.slots = [];
  rt.queue = [];
  rt.dirty = false;
  rt.rendering = false;
  let args = initial;
  const pass = (): void => {
    rt.rendering = true;
    try {
      do {
        rt.dirty = false;
        rt.cursor = 0;
        rt.queue = [];
        useMapOverlay(args.map, args.builder, args.theme, args.items, COLORS);
        const effects = rt.queue as PendingEffect[];
        for (const e of effects) {
          e.slot.cleanup?.();
          e.slot.cleanup = undefined;
        }
        for (const e of effects) {
          const cleanup = e.fn();
          e.slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
          e.slot.deps = e.deps;
          e.slot.ran = true;
        }
      } while (rt.dirty);
    } finally {
      rt.rendering = false;
    }
  };
  rt.rerender = pass;
  pass();
  return {
    rerender(next: Partial<HookArgs>): void {
      args = { ...args, ...next };
      pass();
    },
    unmount(): void {
      for (const s of rt.slots as Slot[]) {
        s.cleanup?.();
        s.cleanup = undefined;
      }
    },
  };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const SVG = '<svg viewBox="0 0 24 24"><path d="M2 2h4" stroke="currentColor"/></svg>';
const BASE = [
  { id: 'bg', type: 'background' },
  { id: 'road', type: 'line' },
  { id: 'labels-a', type: 'symbol' },
  { id: 'labels-b', type: 'symbol' },
];
const DATA_IDS = ['alpha', 'beta', 'gamma'];

const fc = (n: number): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: Array.from({ length: n }, (_, i) => ({
    type: 'Feature',
    properties: { i },
    geometry: { type: 'Point', coordinates: [i, i] },
  })),
});

function overlaySpec(theme: ShellTheme, count = 1, withImage = false): MapOverlaySpec {
  const circle = (id: string): LayerSpecification =>
    ({
      id,
      type: 'circle',
      source: 'ov-src',
      paint: { 'circle-color': theme === 'night' ? '#ffffff' : '#000000' },
    }) as LayerSpecification;
  return {
    sources: { 'ov-src': fc(count) },
    layers: [circle('ov-a'), circle('ov-b')],
    ...(withImage ? { images: [{ id: 'ov-img', svg: SVG, size: { width: 8, height: 8 } }] } : {}),
  };
}

function rigWithDataLayers(): LayersRig {
  const rig = createLayersRig(DATA_IDS.map((id) => ({ id, visibleByDefault: undefined })));
  rig.map.setBaseLayers(BASE);
  return rig;
}

const results = [{ adapterId: LAYERS_SOURCE_ID, data: layersFixtureData }] as unknown as Parameters<
  typeof mountAllLayers
>[1]['results'];

/** Mounts the data layers now and again on every `style.load`, like the shell does (before the overlay). */
function mountDataLayers(rig: LayersRig): void {
  const mount = (): boolean => {
    mountAllLayers(rig.asMap, {
      results,
      layerRegistry: rig.registry,
      selectionOutline: newSelectionOutline(),
      activeLayerId: null,
      selectedId: null,
    });
    return true;
  };
  createMountScheduler(rig.map as unknown as MountSchedulerMap, mount).run();
}

const baseArgs = (rig: LayersRig, builder: Builder | undefined, theme: ShellTheme = 'light'): HookArgs => ({
  map: rig.asMap,
  builder,
  theme,
  items: [],
});

/** Fill layers, then the basemap labels, then overlay layers in order, then every selection outline layer on top. */
function expectOverlayBetweenDataAndSelection(ids: string[]): void {
  const at = (id: string): number => ids.indexOf(id);
  const selection = ids.filter((id) => id.startsWith('cl-selected-'));
  expect(selection.length).toBeGreaterThan(0);
  expect(new Set(ids).size).toBe(ids.length);
  expect(at('ov-a')).toBeGreaterThan(-1);
  expect(at('ov-b')).toBe(at('ov-a') + 1);
  for (const id of DATA_IDS) expect(at(id)).toBeLessThan(at('labels-a'));
  expect(at('ov-a')).toBeGreaterThan(at('labels-b'));
  for (const id of selection) expect(at(id)).toBeGreaterThan(at('ov-b'));
  expect(ids.slice(-selection.length)).toEqual(selection);
}

describe('useMapOverlay: app without mapOverlay (Req 22.4, 22.5)', () => {
  it('adds no sources, layers, images or listeners, and makes no mount calls', () => {
    const rig = rigWithDataLayers();
    mountDataLayers(rig);
    const styleLoadListeners = rig.map.listenerCount('style.load');
    reg.ensured.length = 0;

    const hook = renderOverlayHook(baseArgs(rig, undefined));
    // The data layers' own scheduler re-mounts them after a style swap; compare from there.
    rig.map.resetStyle();
    const layersBefore = rig.map.layerIds();
    const sourceCalls = new Map(rig.addSourceCalls);
    const layerCalls = new Map(rig.addLayerCalls);
    hook.rerender({ theme: 'night' });

    expect(rig.map.listenerCount('style.load')).toBe(styleLoadListeners);
    expect(rig.map.getSource('ov-src')).toBeUndefined();
    expect(rig.addSourceCalls).toEqual(sourceCalls);
    expect(rig.addLayerCalls).toEqual(layerCalls);
    expect(rig.map.layerIds().filter((id) => id.startsWith('ov-'))).toEqual([]);
    expect(rig.map.layerIds()).toEqual(layersBefore);
    expect(reg.ensured).toEqual([]);
    expect(() => hook.unmount()).not.toThrow();
  });

  it('does nothing while the map is not created yet', () => {
    const builder: Builder = vi.fn(() => overlaySpec('light'));
    const rig = rigWithDataLayers();
    const hook = renderOverlayHook({ ...baseArgs(rig, builder), map: null });
    expect(rig.map.layerIds()).toEqual(['bg', 'road', 'labels-a', 'labels-b']);
    expect(rig.map.listenerCount('style.load')).toBe(0);
    expect(() => hook.unmount()).not.toThrow();
  });
});

describe('useMapOverlay: placement in the full mount path (Req 18.7, 18.8)', () => {
  it('sits above the labels and the fill layers and below the selection outline', () => {
    const rig = rigWithDataLayers();
    mountDataLayers(rig);
    renderOverlayHook(baseArgs(rig, () => overlaySpec('light')));
    expectOverlayBetweenDataAndSelection(rig.map.layerIds());
  });

  it('keeps that order after resetStyle and a theme switch, and registers images once per style swap', async () => {
    const rig = rigWithDataLayers();
    mountDataLayers(rig);
    reg.ensured.length = 0;
    const builder: Builder = ({ theme }) => overlaySpec(theme, 1, true);
    const hook = renderOverlayHook(baseArgs(rig, builder));
    await flush();
    expectOverlayBetweenDataAndSelection(rig.map.layerIds());
    expect(reg.ensured).toEqual([['ov-img']]);
    expect(rig.map.imageIds()).toEqual(['ov-img']);

    rig.map.resetStyle();
    await flush();
    expectOverlayBetweenDataAndSelection(rig.map.layerIds());
    expect(reg.ensured).toEqual([['ov-img'], ['ov-img']]);
    expect(rig.map.imageIds()).toEqual(['ov-img']);
    expect(rig.addSourceCalls.get('ov-src')).toBe(2);

    // A repeated style.load for the same style changes nothing.
    rig.map.replayStyleLoad();
    await flush();
    expect(reg.ensured).toHaveLength(2);
    expect(rig.addLayerCalls.get('ov-a')).toBe(2);

    hook.rerender({ theme: 'night' });
    await flush();
    expectOverlayBetweenDataAndSelection(rig.map.layerIds());
    expect(rig.map.getLayer('ov-a')).toMatchObject({ paint: { 'circle-color': '#ffffff' } });
    expect(reg.ensured).toHaveLength(2);

    rig.map.resetStyle();
    await flush();
    expectOverlayBetweenDataAndSelection(rig.map.layerIds());
    expect(rig.map.getLayer('ov-a')).toMatchObject({ paint: { 'circle-color': '#ffffff' } });
    expect(reg.ensured).toHaveLength(3);
  });

  it('removes only what the overlay added when the shell unmounts', async () => {
    const rig = rigWithDataLayers();
    mountDataLayers(rig);
    const withoutOverlay = rig.map.layerIds();
    const hook = renderOverlayHook(baseArgs(rig, () => overlaySpec('light', 1, true)));
    await flush();
    const listeners = rig.map.listenerCount('style.load');
    hook.unmount();
    expect(rig.map.layerIds()).toEqual(withoutOverlay);
    expect(rig.map.getSource('ov-src')).toBeUndefined();
    expect(rig.map.imageIds()).toEqual([]);
    expect(rig.map.listenerCount('style.load')).toBe(listeners - 1);
    rig.map.resetStyle();
    expect(rig.map.layerIds().filter((id) => id.startsWith('ov-'))).toEqual([]);
  });
});

/** A builder that reads outside state and reports changes through `subscribe`. */
function externalBuilder() {
  const store = { count: 1, listeners: new Set<() => void>() };
  const calls = vi.fn();
  const unsubscribe = vi.fn();
  const subscribe = vi.fn((listener: () => void) => {
    store.listeners.add(listener);
    return () => {
      unsubscribe();
      store.listeners.delete(listener);
    };
  });
  const builder: Builder = Object.assign(
    (ctx: { theme: ShellTheme }): MapOverlaySpec => {
      calls();
      return overlaySpec(ctx.theme, store.count);
    },
    { subscribe },
  );
  const change = (count: number): void => {
    store.count = count;
    for (const listener of [...store.listeners]) listener();
  };
  return { builder, store, calls, subscribe, unsubscribe, change };
}

describe('useMapOverlay: builder subscribe (task 15.3 path)', () => {
  it('rebuilds on a change with setData, without adding sources or layers again', () => {
    const rig = rigWithDataLayers();
    mountDataLayers(rig);
    const ext = externalBuilder();
    renderOverlayHook(baseArgs(rig, ext.builder));
    expect(ext.subscribe).toHaveBeenCalledTimes(1);
    expect(ext.calls).toHaveBeenCalledTimes(1);
    expect(rig.addSourceCalls.get('ov-src')).toBe(1);
    expect(rig.addLayerCalls.get('ov-a')).toBe(1);
    expect(rig.setDataCalls.get('ov-src') ?? 0).toBe(0);

    ext.change(3);
    expect(ext.calls).toHaveBeenCalledTimes(2);
    expect(rig.setDataCalls.get('ov-src')).toBe(1);
    expect((rig.map.getSource('ov-src')?.data as GeoJSON.FeatureCollection).features).toHaveLength(3);
    expect(rig.addSourceCalls.get('ov-src')).toBe(1);
    expect(rig.addLayerCalls.get('ov-a')).toBe(1);
    expect(rig.addLayerCalls.get('ov-b')).toBe(1);
    expectOverlayBetweenDataAndSelection(rig.map.layerIds());

    ext.change(5);
    expect(rig.setDataCalls.get('ov-src')).toBe(2);
    expect(rig.addLayerCalls.get('ov-a')).toBe(1);
    // Subscribing once is enough: the effect did not run again.
    expect(ext.subscribe).toHaveBeenCalledTimes(1);
  });

  it('does not rebuild when the reported state is unchanged by the builder, and ignores a change before it listens', () => {
    const rig = rigWithDataLayers();
    const ext = externalBuilder();
    ext.change(9);
    expect(ext.calls).not.toHaveBeenCalled();
    renderOverlayHook(baseArgs(rig, ext.builder));
    expect(ext.calls).toHaveBeenCalledTimes(1);
    expect((rig.map.getSource('ov-src')?.data as GeoJSON.FeatureCollection).features).toHaveLength(9);
  });

  it('unsubscribes on unmount and when the builder is replaced', () => {
    const rig = rigWithDataLayers();
    const first = externalBuilder();
    const second = externalBuilder();
    const hook = renderOverlayHook(baseArgs(rig, first.builder));
    expect(first.store.listeners.size).toBe(1);

    hook.rerender({ builder: second.builder });
    expect(first.unsubscribe).toHaveBeenCalledTimes(1);
    expect(first.store.listeners.size).toBe(0);
    expect(second.store.listeners.size).toBe(1);

    hook.rerender({ theme: 'night', items: [] });
    expect(second.subscribe).toHaveBeenCalledTimes(1);
    expect(second.unsubscribe).not.toHaveBeenCalled();

    hook.unmount();
    expect(second.unsubscribe).toHaveBeenCalledTimes(1);
    expect(second.store.listeners.size).toBe(0);
    // A late notification after unmount does nothing.
    const calls = second.calls.mock.calls.length;
    second.change(4);
    expect(second.calls).toHaveBeenCalledTimes(calls);
  });

  it('survives a subscribe that throws or returns no function', () => {
    const rig = rigWithDataLayers();
    const throwing: Builder = Object.assign(() => overlaySpec('light'), {
      subscribe: () => {
        throw new Error('subscribe failed');
      },
    });
    const hookA = renderOverlayHook(baseArgs(rig, throwing));
    expect(rig.map.getLayer('ov-a')).toBeDefined();
    expect(() => hookA.unmount()).not.toThrow();

    const rigB = rigWithDataLayers();
    const noCleanup: Builder = Object.assign(() => overlaySpec('light'), {
      subscribe: (() => undefined) as unknown as (listener: () => void) => () => void,
    });
    const hookB = renderOverlayHook(baseArgs(rigB, noCleanup));
    expect(rigB.map.getLayer('ov-a')).toBeDefined();
    expect(() => hookB.unmount()).not.toThrow();
  });
});

describe('useMapOverlay: builder that throws', () => {
  it('gives an empty overlay without crashing, and recovers when the builder works again', () => {
    const rig = rigWithDataLayers();
    mountDataLayers(rig);
    const layersBefore = rig.map.layerIds();
    let broken = true;
    const listeners = new Set<() => void>();
    const builder: Builder = Object.assign(
      (): MapOverlaySpec => {
        if (broken) throw new Error('builder failed');
        return overlaySpec('light');
      },
      {
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    );
    let hook: ReturnType<typeof renderOverlayHook> | undefined;
    expect(() => {
      hook = renderOverlayHook(baseArgs(rig, builder));
    }).not.toThrow();
    expect(rig.map.layerIds()).toEqual(layersBefore);
    expect(rig.map.getSource('ov-src')).toBeUndefined();

    expect(() => rig.map.resetStyle()).not.toThrow();
    expect(rig.map.layerIds().filter((id) => id.startsWith('ov-'))).toEqual([]);

    broken = false;
    for (const l of listeners) l();
    expectOverlayBetweenDataAndSelection(rig.map.layerIds());
    expect(() => hook?.unmount()).not.toThrow();
  });

  it('removes a mounted overlay when the builder starts to throw', () => {
    const rig = rigWithDataLayers();
    mountDataLayers(rig);
    let broken = false;
    const listeners = new Set<() => void>();
    const builder: Builder = Object.assign(
      (): MapOverlaySpec => {
        if (broken) throw new Error('builder failed');
        return overlaySpec('light');
      },
      {
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    );
    renderOverlayHook(baseArgs(rig, builder));
    expect(rig.map.getLayer('ov-a')).toBeDefined();
    broken = true;
    for (const l of listeners) l();
    expect(rig.map.layerIds().filter((id) => id.startsWith('ov-'))).toEqual([]);
    expect(rig.map.getSource('ov-src')).toBeUndefined();
    expect(rig.map.layerIds().filter((id) => id.startsWith('cl-selected-')).length).toBeGreaterThan(0);
  });
});
