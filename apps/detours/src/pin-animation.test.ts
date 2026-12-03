import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveMapOverlay, useShellStore } from '@cartolage/skeleton';
import type { Collection, ScoredItem, ShellTheme } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import {
  ROUTE_LINES_SOURCE_ID,
  STOP_PINS_SOURCE_ID,
  STOP_PIN_IMAGE_LAYER_ID,
  STOP_PIN_LAYER_ID,
  STOP_PIN_NUMBER_LAYER_ID,
  buildMapOverlay,
  detoursMapOverlay,
  pinAnimator,
  stopPinIds,
} from './map-overlay';
import {
  PIN_ANIMATION_FRAMES,
  PIN_FRAME_MS,
  PIN_HIDDEN_FRAME,
  PIN_RATTLE_MAX_DEG,
  PIN_SETTLED_FRAME,
  createPinAnimator,
  pinFrameAt,
  pinKeyframe,
} from './pin-animation';
import { PIN_ANIMATION_MS, PIN_DROP_MAX_TOTAL_MS, PIN_DROP_STAGGER_MS, createPinRevealTracker } from './pin-drop';
import { getPublishedItinerary, publishItinerary } from './itinerary-store';
import { addStop, createItinerary } from './scheduler/itinerary-state';

const THEMES: readonly ShellTheme[] = ['night', 'light'];
const BASE_TOKEN_MS = 250;
const MAX_PIN_MS = 400;

function place(id: string): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'attractions',
    lngLat: [-112.07, 33.45],
    rating: 4.5,
    numReviews: 50,
    reviewDates: null,
    distanceMi: 1,
    bayesianRating: 4.4,
    recencyValue: null,
    demoData: true,
  };
}

function itinerary(days: Record<string, string[]>): Collection<PlaceItem> {
  let c = createItinerary();
  for (const [bucketId, ids] of Object.entries(days)) {
    for (const id of ids) {
      const r = addStop(c, bucketId, place(id));
      if (r.ok) c = r.value;
    }
  }
  return c;
}

function animator(reduced = false) {
  return createPinAnimator({
    now: () => Date.now(),
    reducedMotion: () => reduced,
    tracker: createPinRevealTracker({ now: () => Date.now(), reducedMotion: () => reduced }),
  });
}

describe('pin keyframes', () => {
  it('uses the base token, 250 ms, which is within the 400 ms per-pin bound', () => {
    expect(PIN_ANIMATION_MS).toBe(BASE_TOKEN_MS);
    expect(PIN_ANIMATION_FRAMES * PIN_FRAME_MS).toBe(BASE_TOKEN_MS);
    expect(PIN_ANIMATION_FRAMES * PIN_FRAME_MS).toBeLessThanOrEqual(MAX_PIN_MS);
  });

  it('keeps the night rattle within 10 degrees on every frame, and light never rotates', () => {
    for (let frame = PIN_HIDDEN_FRAME; frame <= PIN_SETTLED_FRAME; frame += 1) {
      expect(Math.abs(pinKeyframe('night', frame).tiltDeg)).toBeLessThanOrEqual(PIN_RATTLE_MAX_DEG);
      expect(pinKeyframe('light', frame).tiltDeg).toBe(0);
    }
    expect(PIN_RATTLE_MAX_DEG).toBe(10);
    const tilts = Array.from({ length: PIN_ANIMATION_FRAMES }, (_, i) => pinKeyframe('night', i + 1).tiltDeg);
    expect(tilts.some((t) => t > 0) && tilts.some((t) => t < 0)).toBe(true);
  });

  it('rises from below at night and ends at the settled pose', () => {
    const rise = Array.from({ length: PIN_SETTLED_FRAME + 1 }, (_, f) => pinKeyframe('night', f).risePx);
    expect(rise[0]).toBeGreaterThan(0);
    expect(rise.every((r, i) => i === 0 || r <= (rise[i - 1] as number))).toBe(true);
    expect(pinKeyframe('night', PIN_SETTLED_FRAME)).toEqual({ scale: 1, opacity: 1, tiltDeg: 0, risePx: 0 });
  });

  it('blooms open in the light Theme: grows past full size, then settles at 1', () => {
    const scales = Array.from({ length: PIN_ANIMATION_FRAMES }, (_, i) => pinKeyframe('light', i + 1).scale);
    expect(scales[0]).toBeLessThan(0.5);
    expect(Math.max(...scales)).toBeGreaterThan(1);
    expect(pinKeyframe('light', PIN_SETTLED_FRAME).scale).toBe(1);
    expect(pinKeyframe('light', PIN_HIDDEN_FRAME)).toMatchObject({ scale: 0, opacity: 0 });
  });

  it('puts a pin at frame 0 until its step, then settles exactly one animation later', () => {
    expect(pinFrameAt(0, 80)).toBe(PIN_HIDDEN_FRAME);
    expect(pinFrameAt(79, 80)).toBe(PIN_HIDDEN_FRAME);
    expect(pinFrameAt(80, 80)).toBe(1);
    expect(pinFrameAt(80 + PIN_ANIMATION_MS - 1, 80)).toBe(PIN_ANIMATION_FRAMES);
    expect(pinFrameAt(80 + PIN_ANIMATION_MS, 80)).toBe(PIN_SETTLED_FRAME);
  });
});

describe('overlay specs', () => {
  it.each(THEMES)('keeps six layers through the skeleton sanitizer in the %s Theme', (theme) => {
    const spec = resolveMapOverlay(() => buildMapOverlay(itinerary({ 'day-1': ['a', 'b'] }), theme), {
      theme,
      items: [] as ScoredItem<PlaceItem>[],
    });
    expect(spec.layers).toHaveLength(6);
    expect(Object.keys(spec.sources)).toHaveLength(2);
  });

  it.each(THEMES)('drives the pin layers from frames with zero-duration paint transitions in the %s Theme', (theme) => {
    const { layers } = buildMapOverlay(createItinerary(), theme);
    const byId = (id: string) => layers.find((l) => l.id === id) as unknown as {
      layout?: Record<string, unknown>;
      paint?: Record<string, unknown>;
    };
    const circle = byId(STOP_PIN_LAYER_ID);
    const image = byId(STOP_PIN_IMAGE_LAYER_ID);
    const number = byId(STOP_PIN_NUMBER_LAYER_ID);
    expect(JSON.stringify(circle.paint?.['circle-radius'])).toContain('"frame"');
    expect(JSON.stringify(image.layout?.['icon-size'])).toContain('"frame"');
    expect(JSON.stringify(image.layout?.['icon-rotate'])).toContain('"frame"');
    expect(JSON.stringify(number.layout?.['text-rotate'])).toContain('"frame"');
    for (const [layer, keys] of [
      [circle, ['circle-radius-transition', 'circle-opacity-transition', 'circle-stroke-opacity-transition']],
      [image, ['icon-opacity-transition']],
      [number, ['text-opacity-transition']],
    ] as const) {
      for (const key of keys) expect(layer.paint?.[key]).toEqual({ duration: 0, delay: 0 });
    }
  });

  it('builds the full pin set and no frame property when no frames are given', () => {
    const c = itinerary({ 'day-1': ['a', 'b'] });
    const pins = buildMapOverlay(c, 'night').sources[STOP_PINS_SOURCE_ID]?.features ?? [];
    expect(pins).toHaveLength(2);
    expect(pins.every((f) => f.properties !== null && !('frame' in f.properties))).toBe(true);
    expect(buildMapOverlay(c, 'night').sources[ROUTE_LINES_SOURCE_ID]?.features).toHaveLength(1);
  });

  it('does not draw a day route before its pins have settled, then draws it', () => {
    const c = itinerary({ 'day-1': ['a', 'b', 'c'] });
    const routeVertices = (frames: Record<string, number>) => {
      const lines = buildMapOverlay(c, 'light', undefined, new Map(Object.entries(frames))).sources[
        ROUTE_LINES_SOURCE_ID
      ]?.features;
      return lines?.map((l) => (l.geometry as GeoJSON.LineString).coordinates.length) ?? [];
    };
    const S = PIN_SETTLED_FRAME;
    expect(routeVertices({ a: 2, b: 0, c: 0 })).toEqual([]);
    expect(routeVertices({ a: S, b: 3, c: 0 })).toEqual([]);
    expect(routeVertices({ a: S, b: S, c: 1 })).toEqual([2]);
    expect(routeVertices({ a: S, b: S, c: S })).toEqual([3]);
  });

  it('keeps every pin in the source while it waits, with its frame', () => {
    const c = itinerary({ 'day-1': ['a', 'b'] });
    const pins = buildMapOverlay(c, 'night', undefined, new Map([['a', 2]])).sources[STOP_PINS_SOURCE_ID]?.features;
    expect(pins?.map((f) => f.properties?.['frame'])).toEqual([2, PIN_SETTLED_FRAME]);
  });
});

describe('pin animator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('starts pins at their 80 ms steps and settles each one animation later', () => {
    const a = animator();
    const keys = ['a', 'b', 'c'];
    expect([...a.step(keys).frames.values()]).toEqual([1, PIN_HIDDEN_FRAME, PIN_HIDDEN_FRAME]);

    vi.advanceTimersByTime(PIN_DROP_STAGGER_MS);
    expect([...a.step(keys).frames.values()]).toEqual([2, 1, PIN_HIDDEN_FRAME]);

    vi.advanceTimersByTime(PIN_DROP_STAGGER_MS);
    expect([...a.step(keys).frames.values()]).toEqual([4, 2, 1]);

    // At 330 ms: pin a (started 0) and pin b (started 80) are one animation old; pin c (160) is not.
    vi.advanceTimersByTime(PIN_ANIMATION_MS - 80);
    const done = a.step(keys);
    expect([...done.frames.values()]).toEqual([PIN_SETTLED_FRAME, PIN_SETTLED_FRAME, 4]);
    vi.advanceTimersByTime(PIN_DROP_STAGGER_MS);
    const last = a.step(keys);
    expect([...last.frames.values()]).toEqual([PIN_SETTLED_FRAME, PIN_SETTLED_FRAME, PIN_SETTLED_FRAME]);
    expect([...last.reveals.values()].every((r) => !r.isNew && r.revealDelayMs === 0)).toBe(true);
  });

  it('tells listeners at each reveal step and stops once every pin has settled', () => {
    const a = animator();
    const keys = ['a', 'b', 'c'];
    const times: number[] = [];
    const start = Date.now();
    const unsubscribe = a.subscribe(() => {
      times.push(Date.now() - start);
      a.step(keys);
    });
    a.step(keys);
    vi.advanceTimersByTime(PIN_DROP_MAX_TOTAL_MS);
    // Pin b starts at 80 ms and pin c at 160 ms; both ticks happen on those steps (within 20 ms).
    expect(times.some((t) => Math.abs(t - PIN_DROP_STAGGER_MS) <= 20)).toBe(true);
    expect(times.some((t) => Math.abs(t - 2 * PIN_DROP_STAGGER_MS) <= 20)).toBe(true);
    expect(Math.max(...times)).toBeLessThanOrEqual(2 * PIN_DROP_STAGGER_MS + PIN_ANIMATION_MS);
    expect(vi.getTimerCount()).toBe(0);
    unsubscribe();
  });

  it('finishes the whole sequence within 2,000 ms for 3 days of 6 stops', () => {
    const a = animator();
    const keys = Array.from({ length: 18 }, (_, i) => `p${i}`);
    const start = Date.now();
    let settledAt: number | undefined;
    const rebuild = () => {
      const { frames } = a.step(keys);
      if (settledAt === undefined && [...frames.values()].every((f) => f === PIN_SETTLED_FRAME)) {
        settledAt = Date.now() - start;
      }
    };
    a.subscribe(rebuild);
    rebuild();
    vi.advanceTimersByTime(PIN_DROP_MAX_TOTAL_MS);
    expect(settledAt).toBeDefined();
    expect(settledAt as number).toBeLessThanOrEqual(PIN_DROP_MAX_TOTAL_MS);
    // 17 steps of 80 ms plus one 250 ms animation, plus at most one 16 ms tick of lag.
    expect(settledAt as number).toBeLessThanOrEqual(17 * PIN_DROP_STAGGER_MS + PIN_ANIMATION_MS + 16);
  });

  it('shows every pin settled at once under Reduced_Motion, with no timer', () => {
    const a = animator(true);
    a.subscribe(() => undefined);
    const state = a.step(['a', 'b', 'c']);
    expect([...state.frames.values()]).toEqual([PIN_SETTLED_FRAME, PIN_SETTLED_FRAME, PIN_SETTLED_FRAME]);
    expect([...state.reveals.values()].every((r) => !r.isNew && r.revealDelayMs === 0)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    // All pins and routes are in their final state in one build; every transition has zero duration.
    const spec = buildMapOverlay(itinerary({ 'day-1': ['a', 'b', 'c'] }), 'night', state.reveals, state.frames);
    expect(spec.sources[ROUTE_LINES_SOURCE_ID]?.features).toHaveLength(1);
    expect(spec.sources[STOP_PINS_SOURCE_ID]?.features.every((f) => f.properties?.['frame'] === PIN_SETTLED_FRAME)).toBe(true);
    const transitions = JSON.stringify(spec.layers).match(/"[a-z-]+-transition":\{[^}]*\}/g) ?? [];
    expect(transitions.length).toBeGreaterThan(0);
    expect(transitions.every((t) => t.includes('"duration":0'))).toBe(true);
  });

  it('settles a running drop when Reduced_Motion turns on', () => {
    let reduced = false;
    const a = createPinAnimator({
      now: () => Date.now(),
      reducedMotion: () => reduced,
      tracker: createPinRevealTracker({ now: () => Date.now(), reducedMotion: () => reduced }),
    });
    a.subscribe(() => undefined);
    a.step(['a', 'b']);
    expect(vi.getTimerCount()).toBe(1);
    reduced = true;
    expect([...a.step(['a', 'b']).frames.values()]).toEqual([PIN_SETTLED_FRAME, PIN_SETTLED_FRAME]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears its timer on unsubscribe and on reset', () => {
    const a = animator();
    const unsubscribe = a.subscribe(() => undefined);
    a.step(['a', 'b', 'c']);
    expect(vi.getTimerCount()).toBe(1);
    unsubscribe();
    expect(vi.getTimerCount()).toBe(0);

    a.subscribe(() => undefined);
    a.step(['a', 'b', 'c']);
    a.reset();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends the drop at once: every pin settles, listeners are told, no timer remains', () => {
    const a = animator();
    const keys = ['a', 'b', 'c'];
    const listener = vi.fn();
    a.subscribe(listener);
    a.step(keys);
    a.endDrop();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    const state = a.step(keys);
    expect([...state.frames.values()]).toEqual([PIN_SETTLED_FRAME, PIN_SETTLED_FRAME, PIN_SETTLED_FRAME]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the animation running across a rebuild with the same pins (theme switch, style.load)', () => {
    const a = animator();
    const keys = ['a', 'b'];
    a.step(keys);
    vi.advanceTimersByTime(100);
    const first = a.step(keys).frames.get('a');
    const again = a.step(keys).frames.get('a');
    expect(first).toBe(3);
    expect(again).toBe(first);
  });
});

describe('detoursMapOverlay animation', () => {
  const wasReduced = useShellStore.getState().reducedMotion;
  beforeEach(() => {
    useShellStore.setState({ reducedMotion: false });
  });
  afterEach(() => {
    vi.useRealTimers();
    pinAnimator.reset();
    useShellStore.setState({ reducedMotion: wasReduced });
  });

  it('rebuilds on its own as pins reveal, and draws the route after the second pin settles', () => {
    vi.useFakeTimers();
    vi.setSystemTime(2_000_000);
    pinAnimator.reset();
    const original = getPublishedItinerary();
    const c = itinerary({ 'day-1': ['a', 'b'] });
    publishItinerary(c);
    try {
      const ctx = { theme: 'night' as const, items: [] as ScoredItem<PlaceItem>[] };
      const routes = () => detoursMapOverlay(ctx).sources[ROUTE_LINES_SOURCE_ID]?.features.length;
      const frames = () =>
        detoursMapOverlay(ctx).sources[STOP_PINS_SOURCE_ID]?.features.map((f) => f.properties?.['frame']);
      let builds = 0;
      const unsubscribe = detoursMapOverlay.subscribe?.(() => {
        builds += 1;
        detoursMapOverlay(ctx);
      });
      expect(stopPinIds(c)).toEqual(['a', 'b']);
      expect(frames()).toEqual([1, PIN_HIDDEN_FRAME]);
      expect(routes()).toBe(0);
      vi.advanceTimersByTime(PIN_DROP_STAGGER_MS + 100);
      expect(builds).toBeGreaterThan(1);
      expect(routes()).toBe(0);
      vi.advanceTimersByTime(PIN_DROP_STAGGER_MS + PIN_ANIMATION_MS);
      expect(frames()).toEqual([PIN_SETTLED_FRAME, PIN_SETTLED_FRAME]);
      expect(routes()).toBe(1);
      unsubscribe?.();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      publishItinerary(original);
    }
  });
});
