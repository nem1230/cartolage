import { resolveThemeTokens, useShellStore } from '@cartolage/skeleton';
import type { OrnamentAsset, ShellTheme } from '@cartolage/skeleton';
import { CATEGORY_CODE } from './adapters/place-item';
import { categoryBadgeSvg } from './ornaments';
import { THEME_BY_MODE } from './theme-override';

/**
 * Category markers for the places layer: a badge filled with the category's categorical color, a
 * `currentColor` outline (the Theme `text` color, at least 3:1 against `bg`), and a dark glyph.
 * The fill is the same color the layer and CategoryKey use and does not change between Themes
 * (`category-icons.test.ts` checks this). Only the silhouette is themed: a cauldron and a lantern
 * ghost at night, a prickly-pear plate and a blossom in the light Theme. In each Theme the two
 * silhouettes differ, so the categories stay apart in grayscale.
 */
const SIZE = { width: 24, height: 24 };

/** Property value (`category_code`, as text) -> icon, for the places layer `icon` option. */
export function categoryIcons(theme: ShellTheme = useShellStore.getState().theme): Record<string, OrnamentAsset> {
  const { categorical } = resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });
  return {
    [String(CATEGORY_CODE.food)]: {
      svg: categoryBadgeSvg(theme, 'food', categorical[CATEGORY_CODE.food]),
      mapSize: SIZE,
    },
    [String(CATEGORY_CODE.attractions)]: {
      svg: categoryBadgeSvg(theme, 'attractions', categorical[CATEGORY_CODE.attractions]),
      mapSize: SIZE,
    },
  };
}
