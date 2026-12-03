import { addItem, createCollection, moveItem, removeItem } from '@cartolage/skeleton';
import type { Collection, CollectionError, Result } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { computeStopTimes } from './schedule';
import type { ScheduledStop } from './schedule';

export const DAY_BUCKETS: { id: string; label: string }[] = [
  { id: 'day-1', label: 'Day 1' },
  { id: 'day-2', label: 'Day 2' },
  { id: 'day-3', label: 'Day 3' },
];

type ItineraryResult = Result<Collection<PlaceItem>, CollectionError>;

export function createItinerary(): Collection<PlaceItem> {
  return createCollection<PlaceItem>(DAY_BUCKETS);
}

export function addStop(c: Collection<PlaceItem>, bucketId: string, place: PlaceItem): ItineraryResult {
  return addItem(c, bucketId, place.id, place);
}

export function removeStop(c: Collection<PlaceItem>, id: string): ItineraryResult {
  return removeItem(c, id);
}

export function moveStop(
  c: Collection<PlaceItem>,
  id: string,
  toBucketId: string,
  toIndex: number,
): ItineraryResult {
  return moveItem(c, id, toBucketId, toIndex);
}

/** Day (bucket) id and 0-based index of a Stop, or null when the id is not in the itinerary. */
export function locateStop(c: Collection<PlaceItem>, id: string): { bucketId: string; index: number } | null {
  for (const b of c.buckets) {
    const index = b.itemIds.indexOf(id);
    if (index >= 0) return { bucketId: b.id, index };
  }
  return null;
}

/** Moves a Stop one position earlier (`-1`) or later (`1`) within its day. Fails at either end. */
export function moveStopBy(c: Collection<PlaceItem>, id: string, delta: -1 | 1): ItineraryResult {
  const at = locateStop(c, id);
  if (at === null) return moveItem(c, id, '', 0);
  return moveItem(c, id, at.bucketId, at.index + delta);
}

/** Moves a Stop to the last position of `bucketId`. Choosing the Stop's current day returns `c` unchanged. */
export function moveStopToDay(c: Collection<PlaceItem>, id: string, bucketId: string): ItineraryResult {
  const at = locateStop(c, id);
  if (at !== null && at.bucketId === bucketId) return { ok: true, value: c };
  const dest = c.buckets.find((b) => b.id === bucketId);
  return moveItem(c, id, bucketId, dest === undefined ? 0 : dest.itemIds.filter((x) => x !== id).length);
}

/** Removes every Stop whose place id is not in `inRadiusIds`. */
export function pruneOutOfRadius(
  c: Collection<PlaceItem>,
  inRadiusIds: ReadonlySet<string>,
): { collection: Collection<PlaceItem>; removedCount: number } {
  const items: Record<string, PlaceItem> = {};
  let removedCount = 0;
  for (const [id, item] of Object.entries(c.items)) {
    if (inRadiusIds.has(id)) items[id] = item;
    else removedCount += 1;
  }
  if (removedCount === 0) return { collection: c, removedCount: 0 };
  return {
    collection: {
      buckets: c.buckets.map((b) => ({ ...b, itemIds: b.itemIds.filter((id) => inRadiusIds.has(id)) })),
      items,
    },
    removedCount,
  };
}

/** Moves Stops from buckets beyond `days` to the end of the last visible bucket, preserving order. */
export function collapseToDays(c: Collection<PlaceItem>, days: 1 | 2 | 3): Collection<PlaceItem> {
  const lastVisible = days - 1;
  const overflow = c.buckets.slice(days).flatMap((b) => b.itemIds);
  if (overflow.length === 0) return c;
  return {
    buckets: c.buckets.map((b, i) => {
      if (i < lastVisible) return { ...b, itemIds: [...b.itemIds] };
      if (i === lastVisible) return { ...b, itemIds: [...b.itemIds, ...overflow] };
      return { ...b, itemIds: [] };
    }),
    items: { ...c.items },
  };
}

/** Per-day schedule for the bucket's Stops in order. Unknown bucket yields no stops. */
export function scheduleDay(c: Collection<PlaceItem>, bucketId: string): ScheduledStop[] {
  const bucket = c.buckets.find((b) => b.id === bucketId);
  if (bucket === undefined) return [];
  const stops = bucket.itemIds.flatMap((id) => {
    const item = c.items[id];
    return item === undefined ? [] : [{ category: item.category, lngLat: item.lngLat }];
  });
  return computeStopTimes(stops);
}
