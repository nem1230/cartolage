import { distanceBetween } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { DAY_WINDOW, computeStopTimes } from './schedule';

export const MAX_STOPS_PER_DAY = 6;

/**
 * Reorders `places` by nearest neighbor (haversine, miles), starting from the first place.
 * Ties go to the place that appears earlier in the input.
 */
export function orderByNearestNeighbor(places: readonly PlaceItem[]): PlaceItem[] {
  if (places.length === 0) return [];
  const remaining = places.slice(1);
  const ordered: PlaceItem[] = [places[0]];
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1];
    let bestIndex = 0;
    let bestDistanceMi = Infinity;
    remaining.forEach((candidate, i) => {
      const distanceMi = distanceBetween(last.lngLat, candidate.lngLat, 'mi');
      if (distanceMi < bestDistanceMi) {
        bestDistanceMi = distanceMi;
        bestIndex = i;
      }
    });
    ordered.push(remaining.splice(bestIndex, 1)[0]);
  }
  return ordered;
}

function currentEndMin(day: readonly PlaceItem[]): number {
  if (day.length === 0) return DAY_WINDOW.startMin;
  const times = computeStopTimes(day);
  return times[times.length - 1].endMin;
}

/**
 * Greedy auto-plan. Takes Places in rank order and assigns each to the day with the earliest
 * current end time whose Day_Window can still contain it (at most 6 Stops per day). Places with
 * no room are left unassigned. Each day is then reordered by nearest neighbor from its
 * highest-ranked Stop. Returns one array per day. Callers pass only in-radius Places.
 */
export function buildAutoPlan(rankedPlaces: readonly PlaceItem[], dayCount: number): PlaceItem[][] {
  const days: PlaceItem[][] = Array.from({ length: Math.max(0, Math.floor(dayCount)) }, () => []);
  for (const place of rankedPlaces) {
    let chosen = -1;
    let chosenEndMin = Infinity;
    days.forEach((day, i) => {
      if (day.length >= MAX_STOPS_PER_DAY) return;
      const times = computeStopTimes([...day, place]);
      if (times[times.length - 1].conflict) return;
      const endMin = currentEndMin(day);
      if (endMin < chosenEndMin) {
        chosen = i;
        chosenEndMin = endMin;
      }
    });
    if (chosen >= 0) days[chosen].push(place);
  }
  return days.map(orderByNearestNeighbor);
}
