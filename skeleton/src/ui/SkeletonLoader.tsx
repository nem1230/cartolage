import type { ReactElement } from 'react';
import { Ornament } from './ornament';
import { useShellStore } from './store';

/** Placeholder row count bounds (Req 10.1). */
export const SKELETON_MIN_ROWS = 3;
export const SKELETON_MAX_ROWS = 8;
export const SKELETON_DEFAULT_ROWS = 5;

/** Whole number of placeholder rows, clamped to 3..8. Non-finite input gives the default. */
export function clampSkeletonRows(rows: number): number {
  if (!Number.isFinite(rows)) return SKELETON_DEFAULT_ROWS;
  return Math.min(SKELETON_MAX_ROWS, Math.max(SKELETON_MIN_ROWS, Math.round(rows)));
}

export interface SkeletonLoaderViewProps {
  /** Placeholder rows, clamped to 3..8. */
  rows?: number;
  /** True under Reduced_Motion: the shimmer is switched off by class. */
  reducedMotion?: boolean;
}

/**
 * Presentational first-load placeholder: a polite status with the loading text and
 * placeholder rows. The rows are decorative; the text is the accessible content.
 */
export function SkeletonLoaderView({
  rows = SKELETON_DEFAULT_ROWS,
  reducedMotion = false,
}: SkeletonLoaderViewProps): ReactElement {
  const count = clampSkeletonRows(rows);
  const classes = ['cl-status', 'cl-status-loading', 'cl-skeleton', reducedMotion ? 'cl-skeleton-static' : '']
    .filter((c) => c !== '')
    .join(' ');
  return (
    <div className={classes} role="status">
      <Ornament role="loader" className="cl-loader" />
      <p>Loading data…</p>
      <ul className="cl-skeleton-rows" aria-hidden="true">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="cl-skeleton-row" />
        ))}
      </ul>
    </div>
  );
}

export type SkeletonLoaderProps = Pick<SkeletonLoaderViewProps, 'rows'>;

/** First-load placeholder for the ranked list. Follows the shell's reduced-motion state. */
export function SkeletonLoader({ rows }: SkeletonLoaderProps): ReactElement {
  const reducedMotion = useShellStore((s) => s.reducedMotion);
  return <SkeletonLoaderView rows={rows} reducedMotion={reducedMotion} />;
}
