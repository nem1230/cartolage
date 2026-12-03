import type { Collection } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { createItinerary } from './scheduler/itinerary-state';

/**
 * Latest itinerary, published by `ItineraryPanel` (which owns the editing state) so the map overlay
 * can read it. Module state with a subscribe function; no dependency beyond the stack.
 */
let current: Collection<PlaceItem> = createItinerary();
const listeners = new Set<() => void>();

export function getPublishedItinerary(): Collection<PlaceItem> {
  return current;
}

/** Replaces the published itinerary and tells subscribers. Publishing the same object is a no-op. */
export function publishItinerary(next: Collection<PlaceItem>): void {
  if (next === current) return;
  current = next;
  for (const listener of [...listeners]) listener();
}

/** Calls `listener` after every change. Returns the unsubscribe function. */
export function subscribeItinerary(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The day that new places are added to: its Collection bucket id and its label (for example "Day 2"). */
export interface AddTarget {
  dayId: string;
  dayLabel: string;
}

const DEFAULT_ADD_TARGET: AddTarget = { dayId: 'day-1', dayLabel: 'Day 1' };
let addTarget: AddTarget = DEFAULT_ADD_TARGET;
const addTargetListeners = new Set<() => void>();

/** The day the row action adds to. Day 1 until `ItineraryPanel` publishes its choice. */
export function getAddTarget(): AddTarget {
  return addTarget;
}

/** Publishes the add-target day. Publishing the same day id and label is a no-op. */
export function publishAddTarget(next: AddTarget): void {
  if (next.dayId === addTarget.dayId && next.dayLabel === addTarget.dayLabel) return;
  addTarget = { dayId: next.dayId, dayLabel: next.dayLabel };
  for (const listener of [...addTargetListeners]) listener();
}

/** Calls `listener` after the add-target day changes. Returns the unsubscribe function. */
export function subscribeAddTarget(listener: () => void): () => void {
  addTargetListeners.add(listener);
  return () => {
    addTargetListeners.delete(listener);
  };
}

type AddHandler = (place: PlaceItem) => void;
let addHandler: AddHandler | null = null;

/**
 * Registers the function that adds a place to the itinerary (`ItineraryPanel` owns the editing
 * state). Returns the unregister function; it only clears the slot if `handler` is still the one
 * registered, so a newer registration is not removed by an older cleanup.
 */
export function registerAddHandler(handler: AddHandler): () => void {
  addHandler = handler;
  return () => {
    if (addHandler === handler) addHandler = null;
  };
}

/** Asks the registered handler to add `place`. Does nothing when no handler is registered. */
export function requestAdd(place: PlaceItem): void {
  addHandler?.(place);
}
