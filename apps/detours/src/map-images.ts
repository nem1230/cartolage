import { readableTextColor, resolveThemeTokens } from '@cartolage/skeleton';
import type { DesignTokens, OrnamentImageItem, ShellTheme } from '@cartolage/skeleton';
import { THEME_BY_MODE } from './theme-override';

/**
 * Themed map images for Detours as pure data: one stop pin and one route pattern per Day_Color in
 * each Theme (3 + 3 per Theme, 12 in all). Every Day_Color and outline color is written into the SVG
 * as a hex value taken from the resolved tokens, so the raster step has nothing left to replace.
 * The map overlay registers these before the layers that use them; if one fails to register, the
 * plain numbered circle and the solid Day_Color line stay as the fallback.
 *
 * Night is bone: a bone tag on a cartilage disc for pins, bone segments joined by cartilage discs
 * for routes. Light is bloom: a flower with Day_Color petals for pins, a vine with leaves for routes.
 */

/** Days that have a themed image (1-based). Matches the Okabe-Ito indexes 0 to 2. */
export const IMAGE_DAYS = [1, 2, 3] as const;
export type ImageDay = (typeof IMAGE_DAYS)[number];

export const STOP_PIN_IMAGE_SIZE = { width: 36, height: 36 } as const;
export const ROUTE_PATTERN_IMAGE_SIZE = { width: 24, height: 10 } as const;

/** Cartilage tone. A neutral material color, never a data color. */
const CARTILAGE = '#e8dccb';

export function stopPinImageId(theme: ShellTheme, day: number): string {
  return `detours-pin-${theme}-${day}`;
}

export function routePatternImageId(theme: ShellTheme, day: number): string {
  return `detours-route-${theme}-${day}`;
}

/** Id prefix shared by the images of one Theme; a layer expression appends the day number. */
export function stopPinImagePrefix(theme: ShellTheme): string {
  return `detours-pin-${theme}-`;
}

export function routePatternImagePrefix(theme: ShellTheme): string {
  return `detours-route-${theme}-`;
}

/**
 * Pin outline color: the one of text and surface with the higher contrast against the basemap
 * background, so the outline is at least 3:1 against it in both Themes.
 */
export function pinOutlineColor(tokens: DesignTokens, theme: ShellTheme): string {
  const background = tokens.basemapOverrides[theme]['background']?.['background-color'];
  const bg = typeof background === 'string' ? background : tokens.color.bg;
  return readableTextColor(bg, [tokens.color.text, tokens.color.surface]);
}

const tokensFor = (theme: ShellTheme): DesignTokens => resolveThemeTokens(theme, { themeByMode: THEME_BY_MODE });

const dayColorFor = (tokens: DesignTokens, day: number): string => tokens.categorical[day - 1] ?? tokens.categorical[0];

function svgOf(width: number, height: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${body}</svg>`;
}

/** Shapes drawn twice: a wide outline pass underneath, then the fill pass, so only the outer edge shows the outline. */
function outlined(shapes: string, outline: string, strokeWidth: number): string {
  return `<g fill="${outline}" stroke="${outline}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round">${shapes}</g>`;
}

const filled = (shapes: string, fill: string): string => `<g fill="${fill}">${shapes}</g>`;

// ---------------------------------------------------------------------------------------------
// Stop pins
// ---------------------------------------------------------------------------------------------

/** Bone tag: a shaft with two knobs at each end. The number sits on the shaft. */
const BONE_TAG =
  '<rect x="6" y="11" width="24" height="14" rx="2"/>' +
  '<circle cx="7" cy="11" r="5"/><circle cx="7" cy="25" r="5"/>' +
  '<circle cx="29" cy="11" r="5"/><circle cx="29" cy="25" r="5"/>';

const CARTILAGE_DISC = '<circle cx="18" cy="18" r="15"/>';

function boneTagPin(dayColor: string, outline: string): string {
  return svgOf(
    36,
    36,
    outlined(CARTILAGE_DISC + BONE_TAG, outline, 3) + filled(CARTILAGE_DISC, CARTILAGE) + filled(BONE_TAG, dayColor),
  );
}

/** Five petals around a center, all in the Day_Color, so the number reads on a solid Day_Color. */
const PETALS = [0, 1, 2, 3, 4]
  .map((k) => {
    const angle = (-90 + k * 72) * (Math.PI / 180);
    const cx = (18 + 9.5 * Math.cos(angle)).toFixed(2);
    const cy = (18 + 9.5 * Math.sin(angle)).toFixed(2);
    return `<circle cx="${cx}" cy="${cy}" r="7"/>`;
  })
  .join('');

const FLOWER_CENTER = '<circle cx="18" cy="18" r="9"/>';

function flowerPin(dayColor: string, outline: string): string {
  const seams = `<g fill="none" stroke="${outline}" stroke-opacity="0.45" stroke-width="1">${PETALS}</g>`;
  return svgOf(
    36,
    36,
    outlined(PETALS + FLOWER_CENTER, outline, 3) + filled(PETALS, dayColor) + seams + filled(FLOWER_CENTER, dayColor),
  );
}

/** The three stop pin images for `theme`, one per Day_Color. */
export function stopPinImages(theme: ShellTheme, tokens: DesignTokens = tokensFor(theme)): OrnamentImageItem[] {
  const outline = pinOutlineColor(tokens, theme);
  return IMAGE_DAYS.map((day) => {
    const color = dayColorFor(tokens, day);
    return {
      id: stopPinImageId(theme, day),
      svg: theme === 'night' ? boneTagPin(color, outline) : flowerPin(color, outline),
      size: { ...STOP_PIN_IMAGE_SIZE },
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Route patterns
// ---------------------------------------------------------------------------------------------

const BONE_SEGMENT =
  '<rect x="3" y="3.5" width="14" height="3" rx="0.5"/>' +
  '<circle cx="3.5" cy="3.5" r="2"/><circle cx="3.5" cy="6.5" r="2"/>' +
  '<circle cx="16.5" cy="3.5" r="2"/><circle cx="16.5" cy="6.5" r="2"/>';

const ROUTE_DISC = '<circle cx="21" cy="5" r="2.6"/>';

function boneRoute(dayColor: string, outline: string): string {
  return svgOf(
    24,
    10,
    outlined(BONE_SEGMENT + ROUTE_DISC, outline, 1.4) + filled(ROUTE_DISC, CARTILAGE) + filled(BONE_SEGMENT, dayColor),
  );
}

const VINE = 'M0 5C4 1 8 9 12 5S20 1 24 5';
const LEAVES =
  '<ellipse cx="6" cy="2.4" rx="3" ry="1.4" transform="rotate(-30 6 2.4)"/>' +
  '<ellipse cx="18" cy="7.6" rx="3" ry="1.4" transform="rotate(-30 18 7.6)"/>';

function vineRoute(dayColor: string, outline: string): string {
  return svgOf(
    24,
    10,
    `<path d="${VINE}" fill="none" stroke="${outline}" stroke-width="3.6" stroke-linecap="round"/>` +
      outlined(LEAVES, outline, 1.4) +
      `<path d="${VINE}" fill="none" stroke="${dayColor}" stroke-width="1.8" stroke-linecap="round"/>` +
      filled(LEAVES, dayColor),
  );
}

/** The three route pattern images for `theme`: exactly one per Day_Color. */
export function routePatternImages(theme: ShellTheme, tokens: DesignTokens = tokensFor(theme)): OrnamentImageItem[] {
  const outline = pinOutlineColor(tokens, theme);
  return IMAGE_DAYS.map((day) => {
    const color = dayColorFor(tokens, day);
    return {
      id: routePatternImageId(theme, day),
      svg: theme === 'night' ? boneRoute(color, outline) : vineRoute(color, outline),
      size: { ...ROUTE_PATTERN_IMAGE_SIZE },
    };
  });
}

/** Every themed map image for `theme`: pins first, then route patterns. */
export function detoursMapImages(theme: ShellTheme, tokens: DesignTokens = tokensFor(theme)): OrnamentImageItem[] {
  return [...stopPinImages(theme, tokens), ...routePatternImages(theme, tokens)];
}
