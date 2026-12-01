/** Phoenix Tree and Shade Master Plan citywide canopy goal (percent). Same value as the build script. */
export const TARGET_CANOPY_PERCENTAGE = 25;

/** Percentage points of canopy below the target; never negative. */
export function canopyGapOf(canopyPct: number): number {
  return Math.max(0, TARGET_CANOPY_PERCENTAGE - canopyPct);
}
