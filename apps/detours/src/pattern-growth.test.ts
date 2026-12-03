import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Collection } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { ROUTE_LINES_SOURCE_ID, ROUTE_PATTERN_LAYER_ID, buildMapOverlay, routeDays } from './map-overlay';
import {
  PATTERN_FRAME_MS,
  PATTERN_GROWTH_MS,
  PATTERN_SETTLED_FRAME,
  byGrowthFrame,
  createPatternGrowthAnimator,
  patternFrameAt,
  patternGrowth,
} from './pattern-growth';
import { PIN_SETTLED_FRAME } from './pin-animation';
import { addStop, createItinerary } from './scheduler/itinerary-state';

const SLOW_TOKEN_MS = 600;
const MAX_GROWTH_MS = 1000;
const PATTERN_WIDTH_PX = 10;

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

function itinerary(ids: string[]): Collection<PlaceItem> {
  let c = createItinerary();
  for (const id of ids) {
    const r = addStop(c, 'day-1', place(id));
    if (r.ok) c = r.value;
  }
  return c;
}

describe('pattern growth frames', () => {
  it('uses the slow token and finishes within 1,000 ms', () => {
    expect(PATTERN_GROWTH_MS).toBe(SLOW_TOKEN_MS);
    expect(PATTERN_SETTLED_FRAME * PATTERN_FRAME_MS).toBe(PATTERN_GROWTH_MS);
    expect(PATTERN_GROWTH_MS).toBeLessThanOrEqual(MAX_GROWTH_MS);
    expect(patternFrameAt(PATTERN_GROWTH_MS - 1)).toBeLessThan(PATTERN_SETTLED_FRAME);
    expect(patternFrameAt(PATTERN_GROWTH_MS)).toBe(PATTERN_SETTLED_FRAME);
  });

  it('grows from nothing to the full pattern in non-decreasing steps', () => {
    const steps = Array.from({ length: PATTERN_SETTLED_FRAME + 1 }, (_, f) => patternGrowth(f));
    expect(steps[0]).toBe(0);
    expect(steps[PATTERN_SETTLED_FRAME]).toBe(1);
    expect(steps.every((g, i) => i === 0 || g >= (steps[i - 1] as number))).toBe(true);
  });

  it('builds paint expressions whose settled value is the static pattern, with no frame meaning a settled route', () => {
    const width = byGrowthFrame((g) => PATTERN_WIDTH_PX * g) as unknown as unknown[];
    // ['match', input, frame, value, ..., fallback]: the settled frame's value and the fallback are the static width.
    expect(width[width.indexOf(PATTERN_SETTLED_FRAME) + 1]).toBe(PATTERN_WIDTH_PX);
    expect(width[width.length - 1]).toBe(PATTERN_WIDTH_PX);
    expect(JSON.stringify(width[1])).toContain('"growFrame"');
    const opacity = byGrowthFrame((g) => g) as unknown as unknown[];
    expect(opacity[opacity.indexOf(PATTERN_SETTLED_FRAME) + 1]).toBe(1);
  });
});

describe('growth animator', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('starts a new route at frame 0, grows it, and settles it within the bound', () => {
    let nowMs = 1000;
    const animator = createPatternGrowthAnimator({ now: () => nowMs, reducedMotion: () => false });
    expect(animator.step([1]).get(1)).toBe(0);
    nowMs += PATTERN_FRAME_MS * 2;
    expect(animator.step([1]).get(1)).toBe(2);
    nowMs += PATTERN_GROWTH_MS;
    expect(animator.step([1]).get(1)).toBe(PATTERN_SETTLED_FRAME);
  });

  it('does not regrow a route that stays, and regrows one that leaves and returns', () => {
    let nowMs = 0;
    const animator = createPatternGrowthAnimator({ now: () => nowMs, reducedMotion: () => false });
    animator.step([1]);
    nowMs += PATTERN_GROWTH_MS;
    expect(animator.step([1]).get(1)).toBe(PATTERN_SETTLED_FRAME);
    animator.step([]);
    expect(animator.step([1]).get(1)).toBe(0);
  });

  it('settles every route at once under Reduced_Motion', () => {
    const animator = createPatternGrowthAnimator({ now: () => 0, reducedMotion: () => true });
    expect([...animator.step([1, 2]).values()]).toEqual([PATTERN_SETTLED_FRAME, PATTERN_SETTLED_FRAME]);
  });

  it('notifies listeners at each frame and stops after the last', () => {
    let nowMs = 0;
    const animator = createPatternGrowthAnimator({ now: () => nowMs, reducedMotion: () => false });
    const listener = vi.fn(() => {
      animator.step([1]);
    });
    animator.step([1]);
    const stop = animator.subscribe(listener);
    for (let i = 0; i < PATTERN_SETTLED_FRAME + 2; i += 1) {
      nowMs += PATTERN_FRAME_MS;
      vi.advanceTimersByTime(PATTERN_FRAME_MS);
    }
    expect(listener).toHaveBeenCalledTimes(PATTERN_SETTLED_FRAME);
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });
});

describe('overlay', () => {
  const c = itinerary(['a', 'b']);

  it('keeps the static pattern layer and no growth property when no growth is given', () => {
    const spec = buildMapOverlay(c, 'night');
    const layer = spec.layers.find((l) => l.id === ROUTE_PATTERN_LAYER_ID) as unknown as { paint: Record<string, unknown> };
    expect(layer.paint['line-width']).toBe(PATTERN_WIDTH_PX);
    expect('line-opacity' in layer.paint).toBe(false);
    const features = spec.sources[ROUTE_LINES_SOURCE_ID]?.features ?? [];
    expect(features).toHaveLength(1);
    expect(features.every((f) => f.properties !== null && !('growFrame' in f.properties))).toBe(true);
  });

  it('drives the pattern layer from growFrame with zero-duration transitions when growth is given', () => {
    const spec = buildMapOverlay(c, 'light', undefined, undefined, new Map([[1, 2]]));
    const layer = spec.layers.find((l) => l.id === ROUTE_PATTERN_LAYER_ID) as unknown as { paint: Record<string, unknown> };
    expect(JSON.stringify(layer.paint['line-width'])).toContain('"growFrame"');
    expect(JSON.stringify(layer.paint['line-opacity'])).toContain('"growFrame"');
    expect(layer.paint['line-width-transition']).toEqual({ duration: 0, delay: 0 });
    expect(layer.paint['line-opacity-transition']).toEqual({ duration: 0, delay: 0 });
    const feature = spec.sources[ROUTE_LINES_SOURCE_ID]?.features[0];
    expect(feature?.properties).toMatchObject({ growFrame: 2 });
  });

  it('lists a route day only when its pins have settled', () => {
    expect(routeDays(c)).toEqual([1]);
    expect(routeDays(c, new Map([['a', PIN_SETTLED_FRAME], ['b', 2]]))).toEqual([]);
    expect(routeDays(c, new Map([['a', PIN_SETTLED_FRAME], ['b', PIN_SETTLED_FRAME]]))).toEqual([1]);
  });
});
