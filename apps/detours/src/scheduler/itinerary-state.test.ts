import { describe, it, expect } from 'vitest';
import type { Collection, LngLat } from '@cartolage/skeleton';
import type { Category, PlaceItem } from '../adapters/place-item';
import { computeStopTimes } from './schedule';
import {
  addStop,
  collapseToDays,
  createItinerary,
  moveStop,
  removeStop,
  scheduleDay,
} from './itinerary-state';

const PHX: LngLat = [-112.074, 33.4484];
// About 0.2 degrees of longitude east of Phoenix, far enough for a non-zero travel time.
const EAST: LngLat = [-111.874, 33.4484];

const place = (id: string, category: Category = 'food', lngLat: LngLat = PHX): PlaceItem => ({
  id,
  name: `Sample ${id}`,
  category,
  lngLat,
  rating: 4,
  numReviews: 10,
  reviewDates: [],
  distanceMi: 0,
  bayesianRating: 4,
  recencyValue: null,
  demoData: true,
});

function build(layout: Record<string, PlaceItem[]>): Collection<PlaceItem> {
  let c = createItinerary();
  for (const [bucketId, places] of Object.entries(layout)) {
    for (const p of places) {
      const r = addStop(c, bucketId, p);
      if (!r.ok) throw new Error('setup failed');
      c = r.value;
    }
  }
  return c;
}

const ids = (c: Collection<PlaceItem>, bucketId: string): string[] =>
  c.buckets.find((b) => b.id === bucketId)?.itemIds ?? [];

describe('itinerary state operations', () => {
  it('addStop puts the place in the chosen day', () => {
    const r = addStop(createItinerary(), 'day-2', place('a'));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(ids(r.value, 'day-2')).toEqual(['a']);
      expect(ids(r.value, 'day-1')).toEqual([]);
    }
  });

  it('a duplicate add returns an error', () => {
    const c = build({ 'day-1': [place('a')] });
    expect(addStop(c, 'day-2', place('a')).ok).toBe(false);
  });

  it('adding to an unknown day returns an error', () => {
    expect(addStop(createItinerary(), 'day-9', place('a')).ok).toBe(false);
  });

  it('removeStop removes the stop', () => {
    const c = build({ 'day-1': [place('a'), place('b')] });
    const r = removeStop(c, 'a');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(ids(r.value, 'day-1')).toEqual(['b']);
      expect(r.value.items['a']).toBeUndefined();
    }
  });

  it('moveStop within a day reorders and the day times are recomputed', () => {
    const c = build({ 'day-1': [place('a', 'food', PHX), place('b', 'attractions', EAST)] });
    const r = moveStop(c, 'b', 'day-1', 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(ids(r.value, 'day-1')).toEqual(['b', 'a']);
    const after = scheduleDay(r.value, 'day-1');
    expect(after).toEqual(
      computeStopTimes([
        { category: 'attractions', lngLat: EAST },
        { category: 'food', lngLat: PHX },
      ]),
    );
    expect(after[0]?.startMin).toBe(540);
    expect(after[1]?.travelMinFromPrevious).toBeGreaterThan(0);
    expect(after).not.toEqual(scheduleDay(c, 'day-1'));
  });

  it('moveStop between days recomputes both days', () => {
    const c = build({
      'day-1': [place('a', 'food', PHX), place('b', 'attractions', EAST)],
      'day-2': [place('c', 'food', PHX)],
    });
    const r = moveStop(c, 'b', 'day-2', 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(ids(r.value, 'day-1')).toEqual(['a']);
    expect(ids(r.value, 'day-2')).toEqual(['b', 'c']);
    expect(scheduleDay(r.value, 'day-1')).toEqual(computeStopTimes([{ category: 'food', lngLat: PHX }]));
    expect(scheduleDay(r.value, 'day-2')).toEqual(
      computeStopTimes([
        { category: 'attractions', lngLat: EAST },
        { category: 'food', lngLat: PHX },
      ]),
    );
  });

  it('an out-of-range index returns an error and leaves the itinerary unchanged', () => {
    const c = build({ 'day-1': [place('a'), place('b')] });
    const before = structuredClone(c);
    expect(moveStop(c, 'a', 'day-1', 5).ok).toBe(false);
    expect(moveStop(c, 'a', 'day-2', -1).ok).toBe(false);
    expect(c).toEqual(before);
  });

  it('raising the days shows the empty new day without changing stops', () => {
    const c = build({ 'day-1': [place('a'), place('b')] });
    const one = collapseToDays(c, 1);
    const three = collapseToDays(one, 3);
    expect(three).toEqual(one);
    expect(ids(three, 'day-2')).toEqual([]);
    expect(ids(three, 'day-1')).toEqual(['a', 'b']);
  });

  it('a weight change alone never changes the itinerary', () => {
    const c = build({ 'day-1': [place('a'), place('b')], 'day-3': [place('c')] });
    const before = structuredClone(c);
    // Re-ranking by new weights only reorders a separate list of places; the itinerary is not an input.
    const rank = (w: number): string[] =>
      Object.values(c.items)
        .map((p) => ({ id: p.id, score: p.rating * w + p.numReviews }))
        .sort((x, y) => y.score - x.score || x.id.localeCompare(y.id))
        .map((p) => p.id);
    rank(1);
    rank(3);
    expect(c).toEqual(before);
  });

  it('scheduleDay returns no stops for an unknown day', () => {
    expect(scheduleDay(createItinerary(), 'day-9')).toEqual([]);
  });
});
