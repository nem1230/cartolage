import { afterEach, describe, expect, it } from 'vitest';
import type { Collection } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { buildMapOverlay, buildStopPins, detoursMapOverlay, pinRevealTracker, stopPinIds } from './map-overlay';
import { publishItinerary, getPublishedItinerary } from './itinerary-store';
import {
  PIN_ANIMATION_MS,
  PIN_DROP_MAX_TOTAL_MS,
  PIN_DROP_STAGGER_MS,
  SETTLED_PIN,
  createPinRevealTracker,
  planPinReveal,
  staggerStepMs,
} from './pin-drop';
import type { PinTiming } from './pin-drop';
import { resolveThemeTokens, useShellStore } from '@cartolage/skeleton';
import { addStop, createItinerary, removeStop } from './scheduler/itinerary-state';
import { THEME_BY_MODE } from './theme-override';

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

function clock(start = 1_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

const NONE: ReadonlyMap<string, PinTiming> = new Map();

describe('planPinReveal', () => {
  it('delays new pins 0, 80, 160, ... in order', () => {
    const { reveals } = planPinReveal({ keys: ['a', 'b', 'c'], previous: NONE, nowMs: 0, reducedMotion: false });
    expect([...reveals].map(([k, r]) => [k, r.isNew, r.revealDelayMs])).toEqual([
      ['a', true, 0],
      ['b', true, 80],
      ['c', true, 160],
    ]);
  });

  it('does not animate pins that were already shown, and staggers only the newest', () => {
    const first = planPinReveal({ keys: ['a', 'b'], previous: NONE, nowMs: 0, reducedMotion: false });
    const later = planPinReveal({
      keys: ['a', 'b', 'c', 'd'],
      previous: first.timings,
      nowMs: 10_000,
      reducedMotion: false,
    });
    expect(later.reveals.get('a')).toEqual(SETTLED_PIN);
    expect(later.reveals.get('b')).toEqual(SETTLED_PIN);
    expect(later.reveals.get('c')).toEqual({ isNew: true, revealDelayMs: 0 });
    expect(later.reveals.get('d')).toEqual({ isNew: true, revealDelayMs: 80 });
  });

  it('shows every pin at once with no animation flag under Reduced_Motion', () => {
    const { reveals } = planPinReveal({ keys: ['a', 'b', 'c'], previous: NONE, nowMs: 0, reducedMotion: true });
    expect([...reveals.values()]).toEqual([SETTLED_PIN, SETTLED_PIN, SETTLED_PIN]);
  });

  it('runs no Pin_Drop for an empty plan', () => {
    const { reveals, timings } = planPinReveal({ keys: [], previous: NONE, nowMs: 0, reducedMotion: false });
    expect(reveals.size).toBe(0);
    expect(timings.size).toBe(0);
  });

  it('keeps the whole sequence within 2,000 ms for a large batch', () => {
    const keys = Array.from({ length: 60 }, (_, i) => `p${i}`);
    const { reveals } = planPinReveal({ keys, previous: NONE, nowMs: 0, reducedMotion: false });
    const delays = [...reveals.values()].map((r) => r.revealDelayMs);
    expect(Math.max(...delays) + PIN_ANIMATION_MS).toBeLessThanOrEqual(PIN_DROP_MAX_TOTAL_MS);
    expect(delays).toEqual([...delays].sort((x, y) => x - y));
  });

  it('keeps the full 80 ms step for the largest Auto-plan (3 days x 6 stops)', () => {
    expect(staggerStepMs(18)).toBe(PIN_DROP_STAGGER_MS);
    expect(staggerStepMs(1)).toBe(PIN_DROP_STAGGER_MS);
  });
});

describe('createPinRevealTracker', () => {
  it('answers the same for a rebuild with the same pins (style.load, theme switch)', () => {
    const t = clock();
    const tracker = createPinRevealTracker({ now: t.now, reducedMotion: () => false });
    const first = tracker.reveal(['a', 'b', 'c']);
    const again = tracker.reveal(['a', 'b', 'c']);
    expect(again).toEqual(first);
  });

  it('keeps pending delays shrinking during the drop and settles every pin after it', () => {
    const t = clock();
    const tracker = createPinRevealTracker({ now: t.now, reducedMotion: () => false });
    tracker.reveal(['a', 'b', 'c']);
    t.advance(100);
    const mid = tracker.reveal(['a', 'b', 'c']);
    expect(mid.get('c')).toEqual({ isNew: true, revealDelayMs: 60 });
    t.advance(PIN_DROP_MAX_TOTAL_MS);
    const done = tracker.reveal(['a', 'b', 'c']);
    expect([...done.values()]).toEqual([SETTLED_PIN, SETTLED_PIN, SETTLED_PIN]);
  });

  it('does not replay other pins when a stop is removed or moved', () => {
    const t = clock();
    const tracker = createPinRevealTracker({ now: t.now, reducedMotion: () => false });
    tracker.reveal(['a', 'b', 'c']);
    t.advance(5_000);
    const removed = tracker.reveal(['a', 'c']);
    expect([...removed.values()]).toEqual([SETTLED_PIN, SETTLED_PIN]);
    const moved = tracker.reveal(['c', 'a']);
    expect([...moved.values()]).toEqual([SETTLED_PIN, SETTLED_PIN]);
  });

  it('ends a running drop at once with endDrop', () => {
    const t = clock();
    const tracker = createPinRevealTracker({ now: t.now, reducedMotion: () => false });
    tracker.reveal(['a', 'b', 'c']);
    t.advance(10);
    tracker.endDrop();
    expect([...tracker.reveal(['a', 'b', 'c']).values()]).toEqual([SETTLED_PIN, SETTLED_PIN, SETTLED_PIN]);
  });

  it('follows the Reduced_Motion preference at call time', () => {
    const t = clock();
    let reduced = true;
    const tracker = createPinRevealTracker({ now: t.now, reducedMotion: () => reduced });
    expect(tracker.reveal(['a']).get('a')).toEqual(SETTLED_PIN);
    reduced = false;
    expect(tracker.reveal(['a', 'b']).get('b')).toEqual({ isNew: true, revealDelayMs: 0 });
    expect(tracker.reveal(['a', 'b']).get('a')).toEqual(SETTLED_PIN);
  });

  it('reveals every pin again after reset', () => {
    const t = clock();
    const tracker = createPinRevealTracker({ now: t.now, reducedMotion: () => false });
    tracker.reveal(['a']);
    t.advance(5_000);
    tracker.reset();
    expect(tracker.reveal(['a']).get('a')).toEqual({ isNew: true, revealDelayMs: 0 });
  });
});

describe('overlay properties', () => {
  const tokens = resolveThemeTokens('light', { themeByMode: THEME_BY_MODE });

  it('lists pin ids in Day 1, Day 2, Day 3 order', () => {
    expect(stopPinIds(itinerary({ 'day-1': ['a', 'b'], 'day-2': ['c'], 'day-3': ['d'] }))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('puts id, isNew, and revealDelayMs on each pin and settles pins without a reveal entry', () => {
    const c = itinerary({ 'day-1': ['a', 'b'] });
    const reveals = new Map([['a', { isNew: true, revealDelayMs: 80 }]]);
    const [a, b] = buildStopPins(c, tokens, reveals).features;
    expect(a?.properties).toMatchObject({ id: 'a', n: 1, isNew: true, revealDelayMs: 80 });
    expect(b?.properties).toMatchObject({ id: 'b', n: 2, isNew: false, revealDelayMs: 0 });
    const noReveals = buildStopPins(c, tokens).features;
    expect(noReveals.every((f) => !f.properties.isNew && f.properties.revealDelayMs === 0)).toBe(true);
  });

  it('carries reveals through buildMapOverlay', () => {
    const c = itinerary({ 'day-1': ['a'] });
    const spec = buildMapOverlay(c, 'night', new Map([['a', { isNew: true, revealDelayMs: 0 }]]));
    const pins = Object.values(spec.sources).flatMap((s) => s.features.map((f) => f.properties));
    expect(pins.some((p) => p?.['id'] === 'a' && p['isNew'] === true)).toBe(true);
  });

  afterEach(() => {
    pinRevealTracker.reset();
  });

  it('detoursMapOverlay is stable across rebuilds and does not replay a pin when a stop is removed', () => {
    const original = getPublishedItinerary();
    const wasReduced = useShellStore.getState().reducedMotion;
    useShellStore.setState({ reducedMotion: false });
    pinRevealTracker.reset();
    try {
      publishItinerary(itinerary({ 'day-1': ['a', 'b'] }));
      const pinsOf = () =>
        detoursMapOverlay({ theme: 'light', items: [] }).sources['detours-stop-pins']?.features.map(
          (f) => f.properties,
        );
      const first = pinsOf();
      expect(first?.map((p) => [p?.id, p?.isNew])).toEqual([
        ['a', true],
        ['b', true],
      ]);
      expect(first?.[0]?.revealDelayMs).toBe(0);
      expect(pinsOf()?.map((p) => p?.id)).toEqual(['a', 'b']);

      const removed = removeStop(getPublishedItinerary(), 'b');
      if (removed.ok) publishItinerary(removed.value);
      const after = pinsOf();
      expect(after?.map((p) => p?.id)).toEqual(['a']);
      expect(after?.[0]).toEqual(first?.[0]);
    } finally {
      useShellStore.setState({ reducedMotion: wasReduced });
      publishItinerary(original);
    }
  });
});
