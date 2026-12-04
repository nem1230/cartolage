import { isValidElement } from 'react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { DataModeBanner, LOADING_BANNER_TEXT } from './DataModeBanner';

interface BannerProps {
  className: string;
  role: string;
  children: string;
}

function banner(props: Parameters<typeof DataModeBanner>[0]): BannerProps {
  const element: ReactElement = DataModeBanner(props);
  if (!isValidElement<BannerProps>(element)) throw new Error('not an element');
  return element.props;
}

describe('DataModeBanner', () => {
  it('shows "Live data" in live mode and the app text in demo mode by default', () => {
    expect(banner({ dataMode: 'live', demoBannerText: 'Demo text' }).children).toBe('Live data');
    expect(banner({ dataMode: 'demo', demoBannerText: 'Demo text' }).children).toBe('Demo text');
  });

  it('replaces the text of either mode with the label, and keeps the mode class', () => {
    const live = banner({ dataMode: 'live', demoBannerText: 'Demo text', label: 'Snapshot label' });
    expect(live.children).toBe('Snapshot label');
    expect(live.className).toContain('cl-data-mode-live');
    const demo = banner({ dataMode: 'demo', demoBannerText: 'Demo text', label: 'Other label' });
    expect(demo.children).toBe('Other label');
    expect(demo.className).toContain('cl-data-mode-demo');
  });

  it('says it is loading before the first load, whatever the mode or label (regression)', () => {
    // Before any data arrived the shell's mode defaulted to demo, so the demo text flashed on
    // every page load even when live data then loaded.
    for (const dataMode of ['live', 'demo'] as const) {
      const b = banner({ dataMode, demoBannerText: 'Demo text', label: 'Some label', loading: true });
      expect(b.children).toBe(LOADING_BANNER_TEXT);
      expect(b.className).toContain('cl-data-mode-loading');
      expect(b.className).not.toContain('cl-data-mode-demo');
      expect(b.role).toBe('status');
    }
    expect(LOADING_BANNER_TEXT).toBe('Loading data…');
  });

  it('stays a status region', () => {
    expect(banner({ dataMode: 'live', demoBannerText: 'x', label: 'y' }).role).toBe('status');
  });
});
