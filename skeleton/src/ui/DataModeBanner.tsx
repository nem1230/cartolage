import type { ReactElement } from 'react';
import type { DataMode } from '../adapters/index';

export interface DataModeBannerProps {
  dataMode: DataMode;
  /** Text shown in demo mode (from the app config). */
  demoBannerText: string;
  /** Replaces the default text of the current mode ("Live data", or `demoBannerText`). */
  label?: string;
}

export function DataModeBanner({ dataMode, demoBannerText, label }: DataModeBannerProps): ReactElement {
  const demo = dataMode === 'demo';
  return (
    <div className={`cl-data-mode-banner cl-data-mode-${dataMode}`} role="status">
      {label ?? (demo ? demoBannerText : 'Live data')}
    </div>
  );
}
