import type { ReactElement } from 'react';
import type { DataMode } from '../adapters/index';

export interface DataModeBannerProps {
  dataMode: DataMode;
  /** Text shown in demo mode (from the app config). */
  demoBannerText: string;
}

export function DataModeBanner({ dataMode, demoBannerText }: DataModeBannerProps): ReactElement {
  const demo = dataMode === 'demo';
  return (
    <div
      className={`cl-data-mode-banner cl-data-mode-${dataMode}`}
      role="status"
      style={{ padding: '6px 10px', borderRadius: 4, fontSize: 'var(--cl-font-size-sm, 0.875rem)' }}
    >
      {demo ? demoBannerText : 'Live data'}
    </div>
  );
}
