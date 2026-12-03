import { describe, expect, it } from 'vitest';
import { contrastRatio, createLayerRegistry, resolveThemeTokens } from '@cartolage/skeleton';
import { categoryIcons } from './category-icons';
import { placesLayer } from './config';
import { THEME_BY_MODE } from './theme-override';

const themes = ['light', 'night'] as const;
const tokensFor = (theme: (typeof themes)[number]) => resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });

describe('places layer colors', () => {
  it('uses the same first two categorical colors in both Themes, so the baked icon fills match the layer', () => {
    expect(tokensFor('light').categorical.slice(0, 2)).toEqual(tokensFor('night').categorical.slice(0, 2));
  });

  it('fills the food icon with the first palette color and the attractions icon with the second', () => {
    const [first, second] = tokensFor('light').categorical;
    const icons = categoryIcons();
    expect(icons['0']?.svg).toContain(`fill="${first}"`);
    expect(icons['1']?.svg).toContain(`fill="${second}"`);
  });

  it.each(themes)('legend swatches equal the key colors in the %s Theme', (theme) => {
    const tokens = tokensFor(theme);
    const registry = createLayerRegistry(tokens);
    registry.register(placesLayer);
    const legend = registry.legend('places', {
      type: 'FeatureCollection',
      features: [0, 1].map((code) => ({
        type: 'Feature' as const,
        id: code,
        properties: { category_code: code },
        geometry: { type: 'Point' as const, coordinates: [-112.07, 33.45] },
      })),
    });
    expect(legend.classes.map((c) => [c.label, c.color])).toEqual([
      ['Food', tokens.categorical[0]],
      ['Attraction', tokens.categorical[1]],
    ]);
  });

  it.each(themes)('draws the icon outline (the text color) at 3:1 or more against bg in the %s Theme', (theme) => {
    const { color } = tokensFor(theme);
    expect(contrastRatio(color.text, color.bg)).toBeGreaterThanOrEqual(3);
  });
});
