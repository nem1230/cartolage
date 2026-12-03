import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AreaQuery } from '@cartolage/skeleton';
import { PHOENIX_CENTER } from '../adapters/place-item';
import { DetoursControls } from './DetoursControls';

const area: AreaQuery = { kind: 'radius', center: PHOENIX_CENTER, radius: 40, unit: 'mi' };

describe('DetoursControls', () => {
  const html = renderToStaticMarkup(createElement(DetoursControls, { area, setArea: () => {} }));

  it('renders the radius slider before the Category key', () => {
    const slider = html.indexOf('id="detours-radius"');
    const key = html.indexOf('aria-label="Marker colors"');
    expect(slider).toBeGreaterThan(-1);
    expect(key).toBeGreaterThan(slider);
  });

  it('forwards the area to the radius control', () => {
    expect(html).toContain('40 mi');
  });
});
