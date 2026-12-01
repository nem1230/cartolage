import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AreaQuery } from '@cartolage/skeleton';
import { PHOENIX_CENTER } from '../adapters/place-item';
import { RadiusControl } from './RadiusControl';

const noop = (): void => undefined;

function render(area: AreaQuery): string {
  return renderToStaticMarkup(createElement(RadiusControl, { area, setArea: noop }));
}

describe('RadiusControl', () => {
  const radiusArea: AreaQuery = { kind: 'radius', center: PHOENIX_CENTER, radius: 40, unit: 'mi' };

  it('renders a range input with min 5, max 60, step 5', () => {
    const html = render(radiusArea);
    expect(html).toContain('type="range"');
    expect(html).toContain('min="5"');
    expect(html).toContain('max="60"');
    expect(html).toContain('step="5"');
  });

  it('shows the "N mi" label and accessible label', () => {
    const html = render(radiusArea);
    expect(html).toContain('40 mi');
    expect(html).toContain('aria-valuetext="40 mi"');
    expect(html).toContain('<label for="detours-radius">Search radius:');
    expect(html).toContain('id="detours-radius"');
  });

  it('shows 25 when the area is not a radius', () => {
    const html = render({ kind: 'bbox', bbox: [-113, 33, -111, 34] } as AreaQuery);
    expect(html).toContain('25 mi');
    expect(html).toContain('value="25"');
  });
});
