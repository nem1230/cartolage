import type { ShellTheme } from '@cartolage/skeleton';

/**
 * Detours themed icons as pure data: inline SVG on a 24x24 grid, drawn with `currentColor` plus the
 * one accent `var(--cl-ornament-accent, currentColor)`. Components render them through the
 * skeleton's decorative wrapper, which adds `aria-hidden` and `focusable="false"`; the text label
 * always sits next to the icon and is never changed by it.
 *
 * Within a set every icon has its own silhouette. Asset names are neutral (`potNight`, `bloomMorning`).
 * The map images (stop pins and route patterns) are in `map-images.ts`.
 */

export type CategoryName = 'food' | 'attractions';
export const CATEGORY_KEYS: readonly CategoryName[] = ['food', 'attractions'];

export type DayNumber = 1 | 2 | 3;
export const DAY_NUMBERS: readonly DayNumber[] = [1, 2, 3];

const ACCENT = 'var(--cl-ornament-accent, currentColor)';
const GLYPH = '#1a1a1a';

function svg(body: string): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" ' +
    'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" ' +
    `stroke-linejoin="round">${body}</svg>`
  );
}

// ---------------------------------------------------------------------------------------------
// Category badges (map and key). The badge fill is the categorical color, the same in both Themes.
// ---------------------------------------------------------------------------------------------

function badge(body: string): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" ' +
    `stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
  );
}

/** Wide cauldron on short legs, with two bubbles. */
const potNight = (fill: string): string =>
  badge(
    `<path d="M4 9.5h16v3c0 4.5-3 7.5-8 7.5s-8-3-8-7.5z" fill="${fill}" stroke="currentColor" stroke-width="2"/>` +
      '<path d="M3 9.5h18M8 20l-1 2.5M16 20l1 2.5" fill="none" stroke="currentColor" stroke-width="2"/>' +
      `<circle cx="9.5" cy="14" r="1.4" fill="${GLYPH}"/><circle cx="14.5" cy="15.5" r="1.1" fill="${GLYPH}"/>` +
      `<circle cx="11" cy="5.5" r="1.8" fill="${fill}" stroke="currentColor" stroke-width="1.5"/>`,
  );

/** Tall ghost with a wavy hem and a small lantern glow. */
const ghostNight = (fill: string): string =>
  badge(
    `<path d="M12 2.5a7 7 0 0 1 7 7V21l-2.3-2-2.3 2-2.4-2-2.4 2-2.3-2-2.3 2V9.5a7 7 0 0 1 7-7z" fill="${fill}" stroke="currentColor" stroke-width="2"/>` +
      `<circle cx="9.5" cy="9.5" r="1.3" fill="${GLYPH}"/><circle cx="14.5" cy="9.5" r="1.3" fill="${GLYPH}"/>` +
      `<path d="M10 13.5c1.2 1 2.8 1 4 0" fill="none" stroke="${GLYPH}" stroke-width="1.5"/>`,
  );

/** Round plate with a prickly-pear pad and spines. */
const plateLight = (fill: string): string =>
  badge(
    `<circle cx="12" cy="12" r="10" fill="${fill}" stroke="currentColor" stroke-width="2"/>` +
      `<circle cx="12" cy="12" r="6.800" fill="none" stroke="${GLYPH}" stroke-width="1"/>` +
      `<ellipse cx="12" cy="12" rx="3" ry="4.200" fill="${GLYPH}"/>` +
      `<path d="M12 6.200v1.200M7 12h1.200M16.800 12H18M9 8.500l.8.8M15 8.500l-.8.8" fill="none" stroke="${GLYPH}" stroke-width="1.2"/>`,
  );

/** Six-point blossom with a dark center. */
const blossomLight = (fill: string): string =>
  badge(
    `<path d="M12 1.500l2.600 4.500 5.200-.1-2.600 4.600 2.600 4.500-5.200-.1L12 19.500l-2.600-4.600-5.200.1 2.600-4.500-2.600-4.600 5.200.1z" fill="${fill}" stroke="currentColor" stroke-width="2"/>` +
      `<circle cx="12" cy="10.500" r="2.300" fill="${GLYPH}"/>`,
  );

/** Category badge SVG for `theme`, filled with `fill` (the categorical color). */
export function categoryBadgeSvg(theme: ShellTheme, category: CategoryName, fill: string): string {
  if (theme === 'night') return category === 'food' ? potNight(fill) : ghostNight(fill);
  return category === 'food' ? plateLight(fill) : blossomLight(fill);
}

// ---------------------------------------------------------------------------------------------
// Travel chip
// ---------------------------------------------------------------------------------------------

/** Small bone on a diagonal. */
const boneNight = svg(
  '<g transform="rotate(-40 12 12)"><path d="M7.5 12h9"/>' +
    `<circle cx="6" cy="10.2" r="1.7" fill="${ACCENT}"/><circle cx="6" cy="13.8" r="1.7" fill="${ACCENT}"/>` +
    `<circle cx="18" cy="10.2" r="1.7" fill="${ACCENT}"/><circle cx="18" cy="13.8" r="1.7" fill="${ACCENT}"/></g>`,
);

/** Single leaf with a vein. */
const leafLight = svg(`<path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14z" fill="${ACCENT}"/><path d="M5 19 14 10"/>`);

export const travelChipIcons: Readonly<Record<ShellTheme, string>> = { night: boneNight, light: leafLight };

// ---------------------------------------------------------------------------------------------
// Day headers
// ---------------------------------------------------------------------------------------------

const crescentNight = svg(`<path d="M15.500 3.500a8.500 8.500 0 1 0 5 12.500 7 7 0 0 1-5-12.500z" fill="${ACCENT}"/>`);
const halfMoonNight = svg(`<path d="M12 3.500a8.500 8.500 0 0 0 0 17z" fill="${ACCENT}"/><circle cx="12" cy="12" r="8.500"/>`);
const fullMoonNight = svg(
  `<circle cx="12" cy="12" r="8.500" fill="${ACCENT}"/><circle cx="9.500" cy="9.800" r="1.200"/><circle cx="14.500" cy="14.500" r="1.600"/>`,
);

/** Morning: a bud on a stem, cup still closing. */
const bloomMorning = svg(
  `<path d="M12 3.500c-3 2-5 4-4.500 7.500S10 15 12 15s3.500-.5 4.500-4S15 5.500 12 3.500z" fill="${ACCENT}"/>` +
    '<path d="M12 15v6M12 19c-3 0-4-1.500-4-3 2.500 0 4 1 4 3z"/>',
);
/** Midday: a fully open flower seen from the front. */
const bloomMidday = svg(
  '<circle cx="12" cy="5.500" r="2.600"/><circle cx="17.600" cy="9.600" r="2.600"/><circle cx="15.500" cy="16.200" r="2.600"/>' +
    `<circle cx="8.500" cy="16.200" r="2.600"/><circle cx="6.400" cy="9.600" r="2.600"/><circle cx="12" cy="11.800" r="2.200" fill="${ACCENT}"/>`,
);
/** Evening: a bell flower hanging from a curved stem. */
const bloomEvening = svg(
  '<path d="M6 21c0-9 3-14 9-15"/>' +
    `<path d="M15 6c-2.500 0-3.500 2-3.800 5h7.600C18.500 8 17.500 6 15 6z" fill="${ACCENT}"/>` +
    '<path d="M11.200 11h7.600M15 11v2.500"/>',
);

export const dayHeaderIcons: Readonly<Record<ShellTheme, Readonly<Record<DayNumber, string>>>> = {
  night: { 1: crescentNight, 2: halfMoonNight, 3: fullMoonNight },
  light: { 1: bloomMorning, 2: bloomMidday, 3: bloomEvening },
};

// ---------------------------------------------------------------------------------------------
// Conflict flag
// ---------------------------------------------------------------------------------------------

/** Hourglass with a cobweb across its upper left corner. */
const hourglassNight = svg(
  '<path d="M7 3h10M7 21h10M8 3c0 5 3 6 4 9-1 3-4 4-4 9M16 3c0 5-3 6-4 9 1 3 4 4 4 9"/>' +
    `<path d="M9.500 19.500h5l-2.500-3z" fill="${ACCENT}"/>` +
    '<path d="M2 2l6 6M2 6c2 0 3-1 3-3M2 9.500c4 0 6-2 6-6"/>',
);

/** Flower drooping on a bent stem, one leaf hanging. */
const wiltedLight = svg(
  '<path d="M9 21c0-6 1-9 6-10"/>' +
    `<circle cx="16.500" cy="11" r="2" fill="${ACCENT}"/>` +
    '<path d="M16.500 8.500l1-2.500M19 11l2.500 1M17.500 13.500l1.500 2.200M14 9.500l-1-2.500"/>' +
    '<path d="M9.500 18c-3 0-4.500-1.500-5-3.500 3 0 4.500 1 5 3.500z"/>',
);

export const conflictIcons: Readonly<Record<ShellTheme, string>> = { night: hourglassNight, light: wiltedLight };
