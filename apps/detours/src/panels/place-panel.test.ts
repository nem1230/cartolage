import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ScoredItem } from '@cartolage/skeleton';
import type { PlaceItem } from '../adapters/place-item';
import { LiveAttribution } from './LiveAttribution';
import { PlacePanel } from './PlacePanel';

function place(over: Partial<PlaceItem> = {}): PlaceItem {
  return {
    id: 'p1',
    name: 'Sample Cafe',
    category: 'food',
    lngLat: [-112.07, 33.45],
    rating: 4.5,
    numReviews: 120,
    reviewDates: ['2026-10-01'],
    distanceMi: 1,
    bayesianRating: 4.4,
    recencyValue: 0.8,
    demoData: false,
    webUrl: 'https://example.test/listing/p1',
    ratingImageUrl: 'https://example.test/bubbles/4.5.svg',
    ...over,
  };
}

function scored(item: PlaceItem): ScoredItem<PlaceItem> {
  return { item, id: item.id, score: 50, rank: 1, contributions: [] };
}

function renderPanel(item: PlaceItem): string {
  return renderToStaticMarkup(createElement(PlacePanel, { selected: scored(item), items: [scored(item)] }));
}

describe('PlacePanel live', () => {
  const html = renderPanel(place());

  it('shows bubble image with alt text and a safe external link', () => {
    expect(html).toContain('<img src="https://example.test/bubbles/4.5.svg" alt="Rated 4.5 of 5"');
    expect(html).toContain('href="https://example.test/listing/p1"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('shows both attribution texts', () => {
    expect(html).toContain('Powered by Tripadvisor');
    expect(html).toContain('Data from Tripadvisor (Terra)');
  });

  it('says "No recent review data" for null dates', () => {
    expect(renderPanel(place({ reviewDates: null, recencyValue: null }))).toContain('No recent review data');
  });
});

describe('PlacePanel demo', () => {
  const html = renderPanel(place({ demoData: true, webUrl: undefined, ratingImageUrl: undefined }));

  it('labels synthetic data and shows OSM attribution', () => {
    expect(html).toContain('Demo ratings');
    expect(html).toContain('Demo review dates');
    expect(html).toContain('© OpenStreetMap contributors');
  });

  it('has no image or Tripadvisor link', () => {
    expect(html).not.toContain('<img');
    expect(html).not.toContain('tripadvisor');
    expect(html).not.toContain('Tripadvisor');
  });

  it('does not show an image even if the Place carries live-only fields', () => {
    const withFields = renderPanel(place({ demoData: true }));
    expect(withFields).not.toContain('<img');
    expect(withFields).not.toContain('View on Tripadvisor');
  });
});

describe('PlacePanel heading and category', () => {
  for (const demoData of [false, true]) {
    const mode = demoData ? 'demo' : 'live';
    it(`${mode}: heading is the bare name; Food line`, () => {
      const html = renderPanel(place({ demoData, category: 'food' }));
      expect(html).toContain('<h3 class="cl-subheading">Sample Cafe</h3>');
      expect(html).toContain('<p>Food</p>');
    });
    it(`${mode}: Attraction line`, () => {
      const html = renderPanel(place({ demoData, category: 'attractions', name: 'Sample Museum' }));
      expect(html).toContain('<h3 class="cl-subheading">Sample Museum</h3>');
      expect(html).toContain('<p>Attraction</p>');
    });
  }
});

describe('PlacePanel limited reviews', () => {
  it('shows "Limited reviews" at 4 reviews', () => {
    expect(renderPanel(place({ numReviews: 4 }))).toContain('Limited reviews');
  });
  it('does not show it at 5 reviews', () => {
    expect(renderPanel(place({ numReviews: 5 }))).not.toContain('Limited reviews');
  });
});

describe('LiveAttribution', () => {
  const render = (items: PlaceItem[]): string =>
    renderToStaticMarkup(createElement(LiveAttribution, { selected: null, items: items.map(scored) }));

  it('renders nothing for demo-only items', () => {
    expect(render([place({ demoData: true }), place({ id: 'p2', demoData: true })])).toBe('');
  });
  it('renders nothing for an empty list', () => {
    expect(render([])).toBe('');
  });
  it('renders attribution when any item is live', () => {
    const html = render([place({ demoData: true }), place({ id: 'p2' })]);
    expect(html).toContain('Powered by Tripadvisor');
    expect(html).toContain('Data from Tripadvisor (Terra)');
  });
});
