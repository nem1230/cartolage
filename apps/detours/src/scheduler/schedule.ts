import { distanceBetween } from '@cartolage/skeleton';
import type { LngLat } from '@cartolage/skeleton';
import type { Category } from '../adapters/place-item';

/** Visiting window for one day, in minutes from midnight (09:00-18:00). */
export const DAY_WINDOW = { startMin: 540, endMin: 1080 } as const;

export const VISIT_DURATION_MIN: Record<Category, number> = { food: 60, attractions: 90 };

export const TRAVEL_SPEED_MPH = 25;

export interface ScheduleInput {
  category: Category;
  lngLat: LngLat;
}

export interface ScheduledStop {
  startMin: number;
  endMin: number;
  travelMinFromPrevious: number;
  conflict: boolean;
}

/** Pure function of the ordered stops; the same input always yields the same output. */
export function computeStopTimes(stops: readonly ScheduleInput[]): ScheduledStop[] {
  const result: ScheduledStop[] = [];
  let prev: ScheduleInput | undefined;
  let prevEndMin: number = DAY_WINDOW.startMin;
  for (const stop of stops) {
    const travelMinFromPrevious =
      prev === undefined
        ? 0
        : Math.round((distanceBetween(prev.lngLat, stop.lngLat, 'mi') / TRAVEL_SPEED_MPH) * 60);
    const startMin = prev === undefined ? DAY_WINDOW.startMin : prevEndMin + travelMinFromPrevious;
    const endMin = startMin + VISIT_DURATION_MIN[stop.category];
    result.push({ startMin, endMin, travelMinFromPrevious, conflict: endMin > DAY_WINDOW.endMin });
    prev = stop;
    prevEndMin = endMin;
  }
  return result;
}
