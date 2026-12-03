import { isValidElement } from 'react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { DataModeBanner } from './DataModeBanner';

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

  it('stays a status region', () => {
    expect(banner({ dataMode: 'live', demoBannerText: 'x', label: 'y' }).role).toBe('status');
  });
});
