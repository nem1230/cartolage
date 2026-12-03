import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contrastRatio, readableTextColor, resolveThemeTokens } from '@cartolage/skeleton';
import type { Collection, LngLat, ShellTheme } from '@cartolage/skeleton';
import type { PlaceItem } from './adapters/place-item';
import { stopPinImages } from './map-images';
import { STOP_PIN_LAYER_ID, buildMapOverlay, buildStopPins, pinNumberColor, pinOutlineColor } from './map-overlay';
import { DAY_BUCKETS, addStop, createItinerary } from './scheduler/itinerary-state';
import { THEME_BY_MODE } from './theme-override';

const THEMES: readonly ShellTheme[] = ['light', 'night'];
const TEXT_MIN = 4.5;
const OUTLINE_MIN = 3;

const tokensFor = (theme: ShellTheme) => resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });

function basemapBackground(theme: ShellTheme): string {
  const bg = tokensFor(theme).basemapOverrides[theme]['background']?.['background-color'];
  if (typeof bg !== 'string') throw new Error(`No basemap background color for ${theme}`);
  return bg;
}

function place(id: string, lngLat: LngLat): PlaceItem {
  return {
    id,
    name: `Place ${id}`,
    category: 'attractions',
    lngLat,
    rating: 4,
    numReviews: 10,
    reviewDates: null,
    distanceMi: 0,
    bayesianRating: 4,
    recencyValue: null,
    demoData: true,
  };
}

/** 1 to 3 days with 1 to 4 stops each. */
const planArb: fc.Arbitrary<LngLat[][]> = fc
  .integer({ min: 1, max: 3 })
  .chain((days) =>
    fc.array(fc.array(fc.tuple(fc.double({ min: -180, max: 180, noNaN: true }), fc.double({ min: -90, max: 90, noNaN: true })), { minLength: 1, maxLength: 4 }), {
      minLength: days,
      maxLength: days,
    }),
  );

function build(plan: LngLat[][]): Collection<PlaceItem> {
  let c = createItinerary();
  let n = 0;
  plan.forEach((stops, dayIndex) => {
    for (const lngLat of stops) {
      n += 1;
      const r = addStop(c, (DAY_BUCKETS[dayIndex] as { id: string }).id, place(`p${n}`, lngLat));
      if (!r.ok) throw new Error(`addStop failed: ${JSON.stringify(r.error)}`);
      c = r.value;
    }
  });
  return c;
}

/** The outline hex baked into a pin image: the first `<g fill=X stroke=X>` group, the outer outline pass. */
function bakedOutline(svg: string): string {
  const m = /<g fill="(#[0-9a-fA-F]{6})" stroke="(#[0-9a-fA-F]{6})"/.exec(svg);
  if (m === null || m[1] !== m[2]) throw new Error('No outline group found in pin SVG');
  return m[1] as string;
}

describe('Detours pin contrast', () => {
  // Feature: ui-polish, Property 18: Pin-number contrast for every Day_Color × Theme
  // **Validates: Requirements 26.2, 26.3**
  it('Feature: ui-polish, Property 18: Pin-number contrast for every Day_Color × Theme', () => {
    fc.assert(
      fc.property(fc.constantFrom(...THEMES), planArb, (theme, plan) => {
        const tokens = tokensFor(theme);
        const collection = build(plan);

        // Number text color on the Day_Color fill, read from buildStopPins output (Req 26.2).
        const pins = buildStopPins(collection, tokens).features;
        expect(pins).toHaveLength(plan.reduce((total, stops) => total + stops.length, 0));
        for (const { properties } of pins) {
          expect(properties.color).toBe(tokens.categorical[properties.day - 1]);
          expect(contrastRatio(properties.textColor, properties.color)).toBeGreaterThanOrEqual(TEXT_MIN);
        }

        // Outline vs. basemap background (Req 26.3): the pin circle layer in the overlay.
        const bg = basemapBackground(theme);
        const outline = pinOutlineColor(tokens, theme);
        expect(contrastRatio(outline, bg)).toBeGreaterThanOrEqual(OUTLINE_MIN);
        const circle = buildMapOverlay(collection, theme).layers.find((l) => l.id === STOP_PIN_LAYER_ID);
        const stroke = (circle?.paint as Record<string, unknown> | undefined)?.['circle-stroke-color'];
        expect(stroke).toBe(outline);
        expect(contrastRatio(stroke as string, bg)).toBeGreaterThanOrEqual(OUTLINE_MIN);

        // Outline baked into the themed pin images.
        const images = stopPinImages(theme);
        expect(images).toHaveLength(3);
        images.forEach((image, i) => {
          const baked = bakedOutline(image.svg);
          expect(baked).toBe(outline);
          expect(image.svg).toContain(tokens.categorical[i] as string);
          expect(contrastRatio(baked, bg)).toBeGreaterThanOrEqual(OUTLINE_MIN);
        });
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: ui-polish, Property 18: number text reaches 4.5:1 on all 8 Okabe-Ito colors in both Themes', () => {
    const product = THEMES.flatMap((theme) => tokensFor(theme).categorical.map((color, index) => ({ theme, color, index })));
    expect(product).toHaveLength(16);
    fc.assert(
      fc.property(fc.constantFrom(...product), ({ theme, color }) => {
        const tokens = tokensFor(theme);
        const text = pinNumberColor(color, tokens);
        expect(contrastRatio(text, color)).toBeGreaterThanOrEqual(TEXT_MIN);
        // Theme text or surface is still preferred whenever it already reaches the threshold.
        const themed = readableTextColor(color, [tokens.color.text, tokens.color.surface]);
        if (contrastRatio(themed, color) >= TEXT_MIN) expect(text).toBe(themed);
      }),
      { numRuns: 100 },
    );
  });
});
