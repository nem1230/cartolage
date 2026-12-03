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
  const radiusArea: AreaQuery = { kind: 'radius', center: PHOENIX_CENTER, radius: 8, unit: 'mi' };

  it('renders a range input with min 5, max 10, step 1', () => {
    const html = render(radiusArea);
    expect(html).toContain('type="range"');
    expect(html).toContain('min="5"');
    expect(html).toContain('max="10"');
    expect(html).toContain('step="1"');
  });

  it('shows the "N mi" label and accessible label', () => {
    const html = render(radiusArea);
    expect(html).toContain('8 mi');
    expect(html).toContain('aria-valuetext="8 mi"');
    expect(html).toContain('<label for="detours-radius">Search radius:');
    expect(html).toContain('id="detours-radius"');
  });

  it('shows the 5 mi default when the area is not a radius', () => {
    const html = render({ kind: 'bbox', bbox: [-113, 33, -111, 34] } as AreaQuery);
    expect(html).toContain('5 mi');
    expect(html).toContain('value="5"');
  });
});
