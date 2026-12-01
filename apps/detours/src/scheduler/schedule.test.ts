import { describe, it, expect } from 'vitest';
import { distanceBetween } from '@cartolage/skeleton';
import type { LngLat } from '@cartolage/skeleton';
import { DAY_WINDOW, TRAVEL_SPEED_MPH, computeStopTimes } from './schedule';
import type { ScheduleInput } from './schedule';

/** Degrees of longitude per mile on the equator (same sphere as the haversine helper). */
const DEG_PER_MI = 180 / (Math.PI * 3958.7613);
const ORIGIN: LngLat = [0, 0];
const eastMi = (mi: number): LngLat => [mi * DEG_PER_MI, 0];

const attraction = (lngLat: LngLat = ORIGIN): ScheduleInput => ({ category: 'attractions', lngLat });
const food = (lngLat: LngLat = ORIGIN): ScheduleInput => ({ category: 'food', lngLat });

describe('computeStopTimes (invented places)', () => {
  it('returns an empty list for no stops', () => {
    expect(computeStopTimes([])).toEqual([]);
  });

  it('starts the first stop at 09:00 with no travel, and uses 60 / 90 minute durations', () => {
    const [a, b] = computeStopTimes([food(), attraction()]);
    expect(a).toEqual({ startMin: 540, endMin: 600, travelMinFromPrevious: 0, conflict: false });
    // Same location: no travel time between the two stops.
    expect(b).toEqual({ startMin: 600, endMin: 690, travelMinFromPrevious: 0, conflict: false });
    expect(DAY_WINDOW.startMin).toBe(540);
  });

  it('computes travel minutes as round(distanceMi / 25 * 60) for a worked example', () => {
    const from = ORIGIN;
    const to = eastMi(20);
    const distanceMi = distanceBetween(from, to, 'mi');
    expect(distanceMi).toBeCloseTo(20, 3);
    // 20 mi at 25 mph = 48 minutes.
    expect(TRAVEL_SPEED_MPH).toBe(25);
    const expectedTravel = Math.round((distanceMi / 25) * 60);
    expect(expectedTravel).toBe(48);

    const [a, b] = computeStopTimes([food(from), attraction(to)]);
    expect(b!.travelMinFromPrevious).toBe(48);
    expect(b!.startMin).toBe(a!.endMin + 48); // 600 + 48
    expect(b!.startMin).toBe(648);
    expect(b!.endMin).toBe(738);
  });

  it('does not flag a stop that ends exactly at 18:00', () => {
    // Six co-located attractions: 540 + 6 * 90 = 1080.
    const out = computeStopTimes(Array.from({ length: 6 }, () => attraction()));
    expect(out[5]!.endMin).toBe(1080);
    expect(out[5]!.conflict).toBe(false);
    expect(out.every((s) => !s.conflict)).toBe(true);
  });

  it('flags a stop that ends at 18:01', () => {
    // Five attractions end at 990. A food stop 12.5 mi away adds 30 min travel + 60 visit = 1080.
    const fiveAttractions = Array.from({ length: 5 }, () => attraction());
    const atLimit = computeStopTimes([...fiveAttractions, food(eastMi(12.5))]);
    expect(atLimit[5]!.travelMinFromPrevious).toBe(30);
    expect(atLimit[5]!.endMin).toBe(1080);
    expect(atLimit[5]!.conflict).toBe(false);

    // About 12.92 mi rounds to 31 min of travel, so the stop ends at 1081.
    const pastLimit = computeStopTimes([...fiveAttractions, food(eastMi(12.92))]);
    expect(pastLimit[5]!.travelMinFromPrevious).toBe(31);
    expect(pastLimit[5]!.endMin).toBe(1081);
    expect(pastLimit[5]!.conflict).toBe(true);
  });

  it('flags a seventh co-located attraction as past the end of day', () => {
    const out = computeStopTimes(Array.from({ length: 7 }, () => attraction()));
    expect(out[6]!.endMin).toBe(1170);
    expect(out[6]!.conflict).toBe(true);
  });
});
