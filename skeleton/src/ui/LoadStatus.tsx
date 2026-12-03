import type { ReactElement } from 'react';
import type { LoadStatusKind } from './load-state';
import { Ornament } from './ornament';
import { SkeletonLoader } from './SkeletonLoader';

export interface LoadStatusProps {
  kind: LoadStatusKind;
  /** Error detail shown with the error state. */
  message?: string;
  onRetry?: () => void;
}

/**
 * Load, reload, error, and empty states for the ranked list.
 * First load shows the skeleton; a reload shows only the status text so the last list stays put.
 */
export function LoadStatus({ kind, message = '', onRetry }: LoadStatusProps): ReactElement | null {
  switch (kind) {
    case 'initial-loading':
      return <SkeletonLoader />;
    case 'reloading':
      return (
        <div className="cl-status cl-status-loading" role="status">
          <Ornament role="loader" className="cl-loader" />
          <p>Loading data…</p>
        </div>
      );
    case 'error':
      return (
        <div className="cl-status cl-status-error" role="alert">
          <Ornament role="errorState" className="cl-status-ornament" />
          <p>Could not load data. {message}</p>
          <button type="button" className="cl-button" onClick={onRetry}>
            Retry
          </button>
        </div>
      );
    case 'empty':
      return (
        <div className="cl-status cl-status-empty" role="status">
          <Ornament role="emptyState" className="cl-status-ornament" />
          <p>No data found for this area.</p>
        </div>
      );
    case 'ready':
      return null;
  }
}
