import type { ReactElement } from 'react';
import type { DataMode } from '../adapters/index';

export interface DataModeBannerProps {
  dataMode: DataMode;
  /** Text shown in demo mode (from the app config). */
  demoBannerText: string;
  /** Replaces the default text of the current mode ("Live data", or `demoBannerText`). */
  label?: string;
  /**
   * True before the first load has finished. The mode is not known yet, so the banner says
   * "Loading data…" instead of claiming demo or live data.
   */
  loading?: boolean;
}

export const LOADING_BANNER_TEXT = 'Loading data…';

export function DataModeBanner({ dataMode, demoBannerText, label, loading = false }: DataModeBannerProps): ReactElement {
  if (loading) {
    return (
      <div className="cl-data-mode-banner cl-data-mode-loading" role="status">
        {LOADING_BANNER_TEXT}
      </div>
    );
  }
  const demo = dataMode === 'demo';
  return (
    <div className={`cl-data-mode-banner cl-data-mode-${dataMode}`} role="status">
      {label ?? (demo ? demoBannerText : 'Live data')}
    </div>
  );
}
