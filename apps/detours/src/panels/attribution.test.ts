/**
 * Attribution and mode states in the new layout (ui-polish Requirement 21.1-21.7).
 * All data here is invented sample data; no Tripadvisor content and no network.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ScoredItem } from '@cartolage/skeleton';
import { placeLabel } from '../adapters/place-item';
import type { PlaceItem } from '../adapters/place-item';
import { config } from '../config';
import { LiveAttribution } from './LiveAttribution';
import { PlacePanel } from './PlacePanel';

const BANNER = 'Demo data: live Tripadvisor ratings unavailable.';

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
    webUrl: 'https://example.test/listing/1',
    ratingImageUrl: 'https://example.test/bubble.svg',
    ...over,
  };
}

function scored(item: PlaceItem): ScoredItem<PlaceItem> {
  return { item, id: item.id, score: 50, rank: 1, contributions: [] };
}

const card = (item: PlaceItem): string =>
  renderToStaticMarkup(createElement(PlacePanel, { selected: scored(item), items: [scored(item)] }));
const footer = (items: PlaceItem[]): string =>
  renderToStaticMarkup(createElement(LiveAttribution, { selected: null, items: items.map(scored) }));

describe('live mode place Card (21.1, 21.2)', () => {
  const html = card(place());

  it('shows the bubble image, the numeric rating, and the text "Tripadvisor" together', () => {
    expect(html).toContain('<img src="https://example.test/bubble.svg"');
    expect(html).toMatch(/4\.5 of 5 · Tripadvisor/);
  });

  it('has a "Powered by Tripadvisor" link and a listing link, both opening in a new tab safely', () => {
    const anchors = [...html.matchAll(/<a [^>]*>[^<]*<\/a>/g)].map((m) => m[0]);
    const powered = anchors.find((a) => a.includes('Powered by Tripadvisor'));
    const listing = anchors.find((a) => a.includes('href="https://example.test/listing/1"'));
    expect(powered).toBeDefined();
    expect(listing).toBeDefined();
    for (const a of [powered, listing]) {
      expect(a).toContain('target="_blank"');
      expect(a).toContain('rel="noopener noreferrer"');
    }
  });

  it('does not label live ratings as demo', () => {
    expect(html).not.toContain('Demo ratings');
  });
});

describe('live place with missing fields (21.3)', () => {
  it('omits the image but keeps the numeric rating and attribution text', () => {
    const html = card(place({ ratingImageUrl: undefined }));
    expect(html).not.toContain('<img');
    expect(html).toMatch(/4\.5 of 5 · Tripadvisor/);
    expect(html).toContain('Powered by Tripadvisor');
  });

  it('omits the listing link but keeps the rating and attribution link', () => {
    const html = card(place({ webUrl: undefined }));
    expect(html).not.toContain('example.test/listing');
    expect(html).not.toContain('View on Tripadvisor');
    expect(html).not.toContain('href=""');
    expect(html).toMatch(/4\.5 of 5 · Tripadvisor/);
    expect(html).toContain('Powered by Tripadvisor');
  });

  it('treats empty or non-http URLs as missing', () => {
    const html = card(place({ ratingImageUrl: '', webUrl: 'javascript:void(0)' }));
    expect(html).not.toContain('<img');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('href=""');
    expect(html).not.toContain('View on Tripadvisor');
  });
});

describe('demo mode (21.4, 21.5)', () => {
  const html = card(place({ demoData: true }));

  it('labels the rating "Demo ratings"', () => {
    expect(html).toContain('Demo ratings: 4.5 of 5');
  });

  it('shows no Tripadvisor text, image, or link even if the place carries live-only fields', () => {
    expect(html).not.toMatch(/tripadvisor/i);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('example.test');
  });

  it('shows no footer attribution for demo-only data', () => {
    expect(footer([place({ demoData: true })])).toBe('');
  });

  it('keeps the banner text configured unchanged', () => {
    expect(config.demoBannerText).toBe(BANNER);
  });
});

describe('footer attribution (21.1)', () => {
  it('shows the Tripadvisor footer link whenever live data is shown', () => {
    const html = footer([place()]);
    expect(html).toContain('aria-label="Tripadvisor attribution"');
    expect(html).toContain('href="https://www.tripadvisor.com"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe('mode change without reload (21.6)', () => {
  it('re-renders card and footer from the current place with no leftover from the other mode', () => {
    const live = place();
    const demo = place({ demoData: true });
    const cardLive = card(live);
    const cardDemo = card(demo);
    expect(cardLive).toContain('Tripadvisor');
    expect(cardDemo).not.toMatch(/tripadvisor/i);
    expect(card(live)).toBe(cardLive);
    expect(footer([live])).not.toBe('');
    expect(footer([demo])).toBe('');
    expect(footer([live])).not.toBe('');
  });
});

describe('Tooltip and rating rendering audit (21.1, 21.4)', () => {
  const p = place({ rating: 4.7 });

  it('Tooltip text is the name and category only, with no rating', () => {
    const tip = config.getItemTooltip?.(p);
    expect(tip).toBe(placeLabel(p));
    expect(tip).toBe('Sample Cafe · Food');
    expect(tip).not.toMatch(/4\.7|rating|Tripadvisor|Demo/i);
  });

  it('ranked-list label carries no rating, so no rating appears there without a Demo label', () => {
    const label = config.getItemLabel?.(p);
    expect(label).toBe('Sample Cafe · Food');
    expect(label).not.toMatch(/4\.7/);
  });

  it('itinerary panel sources render no rating or Tripadvisor content', () => {
    // ItineraryPanel only mentions Tripadvisor in its live-mode export copy, so it is checked
    // for rating fields alone; rows render no rating or Tripadvisor content at all.
    const read = (file: string): string =>
      readFileSync(fileURLToPath(new URL(`./${file}`, import.meta.url)), 'utf8');
    expect(read('ItineraryRow.tsx')).not.toMatch(/\.rating\b|ratingImageUrl|webUrl|Tripadvisor/);
    expect(read('ItineraryPanel.tsx')).not.toMatch(/\.rating\b|ratingImageUrl|webUrl/);
  });
});

describe('no Tripadvisor content in browser storage (21.7)', () => {
  const SRC = fileURLToPath(new URL('..', import.meta.url));
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return walk(path);
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });

  it('no non-test source touches browser storage APIs', () => {
    for (const path of walk(SRC)) {
      const text = readFileSync(path, 'utf8');
      expect(text, path).not.toMatch(/\b(localStorage|sessionStorage|indexedDB|openDatabase)\b/);
      expect(text, path).not.toMatch(/document\.cookie/);
      expect(text, path).not.toMatch(/\bcaches\.(open|put)\b/);
    }
  });
});
