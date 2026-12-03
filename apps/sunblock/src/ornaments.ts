import type { ShellTheme } from '@cartolage/skeleton';

/**
 * Sunblock themed icons as pure data: inline SVG markup on a 24x24 grid, drawn with `currentColor`
 * plus the one accent `var(--cl-ornament-accent, currentColor)`. Every icon decorates a tool
 * control (recommendation badge, phase header). Components render them through the skeleton's
 * decorative wrapper, which adds `aria-hidden` and `focusable="false"`; a text label always sits
 * next to the icon.
 *
 * Asset names are neutral on purpose (`treeNight`, `panelBatNight`).
 */

/** The text labels the Recommendation_Badge can show. */
export const RECOMMENDATION_ICON_KEYS = [
  'Plant trees',
  'Rooftop solar',
  'Both',
  'Built shade',
  'Protect existing canopy',
  'Not enough data',
] as const;
export type RecommendationIconKey = (typeof RECOMMENDATION_ICON_KEYS)[number];

export type PhaseNumber = 1 | 2 | 3;
export const PHASE_NUMBERS: readonly PhaseNumber[] = [1, 2, 3];

const ACCENT = 'fill="var(--cl-ornament-accent, currentColor)"';

function svg(body: string): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" ' +
    'fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" ' +
    `stroke-linejoin="round">${body}</svg>`
  );
}

// ---------------------------------------------------------------------------------------------
// Night
// ---------------------------------------------------------------------------------------------

/** Round-crowned tree with a friendly face. */
const treeNight = svg(
  '<path d="M12 3.5c3.6 0 6.2 2.6 6.2 5.8 0 3.2-2.6 5.7-6.2 5.7s-6.2-2.5-6.2-5.7C5.8 6.1 8.4 3.5 12 3.5z"/>' +
    '<path d="M12 15v6M9 21h6"/>' +
    `<circle cx="9.9" cy="8.4" r="1" ${ACCENT}/><circle cx="14.1" cy="8.4" r="1" ${ACCENT}/>` +
    '<path d="M10 11.2c1 1 3 1 4 0"/>',
);

/** Slanted panel under a crescent moon and a small bat. */
const panelBatNight = svg(
  '<path d="M3.5 20.5l2.2-8h14.8l-2.2 8z"/>' +
    '<path d="M4.6 16.5h15.8M10.2 12.5l-1.1 8M15.6 12.5l-.8 8"/>' +
    `<path d="M8 2.8a4 4 0 1 0 3.4 6.2A3.6 3.6 0 0 1 8 2.8z" ${ACCENT}/>` +
    '<path d="M12.5 5.5c1.8.2 3 1 5 1s3.2-.8 5-1c-.5 2.5-1.7 4-3 4.5l-2-1-2 1c-1.3-.5-2.5-2-3-4.5z"/>' +
    '<path d="M16.5 6.5l.5-2.2.5 1.2.5-1.2.5 2.2"/>',
);

/** Smaller tree beside a panel. */
const treePanelNight = svg(
  '<path d="M8 3.2c2.6 0 4.5 1.9 4.5 4.2S10.6 11.6 8 11.600s-4.5-1.9-4.5-4.200S5.4 3.2 8 3.200z"/>' +
    '<path d="M8 11.600v6M5.5 17.600h5"/>' +
    `<circle cx="6.5" cy="7" r=".8" ${ACCENT}/><circle cx="9.5" cy="7" r=".8" ${ACCENT}/>` +
    '<path d="M10.5 21l1.6-6.500h10L20.5 21z"/><path d="M11.3 17.800h10M15.3 14.500l-.8 6.5"/>',
);

/** Flat roof slab on two posts, with a spider hanging from a thread. */
const ramadaNight = svg(
  '<path d="M2.5 7.500h19v3.500h-19z"/>' +
    '<path d="M5.5 11v10M18.5 11v10"/>' +
    '<path d="M12 11v4.5"/>' +
    `<circle cx="12" cy="17.2" r="1.7" ${ACCENT}/>` +
    '<path d="M5.5 11.500c0 2.5 1.7 4 4 4.200M5.5 14.200c1.1.2 2 .8 2.4 1.8"/>',
);

/** Tree on the left, ghost carrying a lantern on the right. */
const treeLanternNight = svg(
  '<path d="M8 3.200c2.6 0 4.5 1.9 4.5 4.200S10.6 11.6 8 11.6 3.5 9.7 3.5 7.4 5.4 3.2 8 3.200z"/>' +
    '<path d="M8 11.600V21M5 21h6"/>' +
    '<path d="M14.5 21v-7a3.750 3.750 0 0 1 7.5 0v7l-1.250-1.4-1.250 1.4-1.250-1.4-1.250 1.4-1.250-1.400z"/>' +
    '<circle cx="16.8" cy="14" r=".7"/><circle cx="19.7" cy="14" r=".7"/>' +
    `<rect x="16.750" y="3.5" width="3" height="4" rx=".8" ${ACCENT}/><path d="M18.250 3.500V2M18.250 7.500V10"/>`,
);

/** Tall ghost with a question mark. */
const ghostQuestionNight = svg(
  '<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.330-2-2.340 2-2.330-2-2.330 2-2.340-2z"/>' +
    '<path d="M10.2 10a1.9 1.9 0 1 1 2.7 1.700c-.6.3-.9.7-.9 1.3"/>' +
    `<circle cx="12" cy="15.5" r=".9" ${ACCENT}/>`,
);

// ---------------------------------------------------------------------------------------------
// Light
// ---------------------------------------------------------------------------------------------

/** Wide umbrella-shaped tree with yellow-green blooms. */
const treeLight = svg(
  '<path d="M3.5 11.500c0-4 3.8-6.5 8.5-6.500s8.5 2.5 8.5 6.500c-2.5 1.2-5.5 1.5-8.5 1.500s-6-.3-8.5-1.500z"/>' +
    '<path d="M12 13v8M12 17.500l-3.5-2.500M12 16l3-2M9.5 21h5"/>' +
    `<circle cx="8" cy="9" r="1" ${ACCENT}/><circle cx="12" cy="7.8" r="1" ${ACCENT}/><circle cx="16" cy="9" r="1" ${ACCENT}/>`,
);

/** Sunflower held above a slanted panel. */
const panelSunflowerLight = svg(
  '<path d="M3.5 21l2-6.500h13l2 6.500z"/>' +
    '<path d="M4.8 17.800h14.400M10.2 14.500l-.8 6.500M14.2 14.500l.8 6.5"/>' +
    '<path d="M12 11.500v3"/>' +
    '<path d="M12 1.800v1.500M12 10.700v-.5M6.8 6.500h1.500M15.7 6.500h1.500M8.3 2.800l1 1M15.7 2.800l-1 1M8.3 10.200l1-1M15.7 10.200l-1-1"/>' +
    `<circle cx="12" cy="6.5" r="2.3" ${ACCENT}/>`,
);

/** Smaller umbrella tree beside a panel. */
const treePanelLight = svg(
  '<path d="M2.5 9c0-3 2.5-4.8 5.5-4.800S13.5 6 13.5 9c-1.8.9-3.6 1.1-5.5 1.100S4.3 9.9 2.5 9z"/>' +
    '<path d="M8 10.100v7M8 13.500l-2-1.500M5 17.500h6"/>' +
    `<circle cx="5.8" cy="7.3" r=".8" ${ACCENT}/><circle cx="10.2" cy="7.3" r=".8" ${ACCENT}/>` +
    '<path d="M10.5 21l1.6-6.500h10L20.5 21z"/><path d="M11.3 17.800h10M15.3 14.500l-.8 6.5"/>',
);

/** Flat roof slab on two posts, with a vine and leaves hanging down. */
const ramadaLight = svg(
  '<path d="M2.5 7.500h19v3.500h-19z"/>' +
    '<path d="M5.5 11v10M18.5 11v10"/>' +
    '<path d="M12 11c-1.5 1.5 1.5 3 0 5"/>' +
    `<path d="M12 13.200c1.8-.2 2.8-1.2 3-2.6-1.8 0-3 1-3 2.600z" ${ACCENT}/>` +
    `<path d="M12 16c-1.8-.2-2.8-1.2-3-2.6 1.8 0 3 1 3 2.600z" ${ACCENT}/>` +
    '<path d="M5.5 14c1.5 1 1.5 2.5 0 3.500M18.5 14c-1.5 1-1.5 2.5 0 3.5"/>',
);

/** Umbrella tree standing in a ring of wildflowers. */
const treeWildflowerLight = svg(
  '<path d="M5.5 9.500c0-3 2.8-5 6.5-5s6.5 2 6.5 5c-2 1-4.2 1.3-6.5 1.300s-4.5-.3-6.5-1.300z"/>' +
    '<path d="M12 10.800v6.700M12 14l-2-1.5"/>' +
    '<ellipse cx="12" cy="20" rx="9" ry="2.5"/>' +
    `<circle cx="5.5" cy="19.6" r="1.1" ${ACCENT}/><circle cx="9.2" cy="21.7" r="1.1" ${ACCENT}/>` +
    `<circle cx="14.8" cy="21.7" r="1.1" ${ACCENT}/><circle cx="18.5" cy="19.6" r="1.1" ${ACCENT}/>`,
);

/** Seed packet with a sprout on its label. */
const seedPacketLight = svg(
  '<path d="M6.5 3.500h11v17h-11z"/>' +
    '<path d="M6.5 6.500h11"/>' +
    '<path d="M12 17v-4.5"/>' +
    `<path d="M12 12.500c-2.2 0-3.2-1.2-3.2-3.2 2.2 0 3.2 1.2 3.2 3.200z" ${ACCENT}/>` +
    `<path d="M12 14.500c2 0 3-1.1 3-3-2 0-3 1.1-3 3z" ${ACCENT}/>`,
);

// ---------------------------------------------------------------------------------------------
// Phase icons
// ---------------------------------------------------------------------------------------------

const crescentNight = svg(`<path d="M15.5 3.500a8.5 8.5 0 1 0 5 12.5 7 7 0 0 1-5-12.500z" ${ACCENT}/>`);
const halfMoonNight = svg(
  `<path d="M12 3.500a8.5 8.5 0 0 0 0 17z" ${ACCENT}/><circle cx="12" cy="12" r="8.5"/>`,
);
const fullMoonNight = svg(
  `<circle cx="12" cy="12" r="8.5" ${ACCENT}/>` +
    '<circle cx="9.5" cy="9.8" r="1.2"/><circle cx="14.5" cy="14.5" r="1.6"/>',
);

const seedLight = svg(
  `<path d="M12 4c4 3 5 7.5 0 16-5-8.5-4-13 0-16z" ${ACCENT}/><path d="M12 9v7"/>`,
);
const sproutLight = svg(
  '<path d="M12 21v-9"/><path d="M7 21h10"/>' +
    `<path d="M12 12c-4 0-6-2-6-6 4 0 6 2 6 6z" ${ACCENT}/>` +
    `<path d="M12 14.500c3.5 0 5.5-1.8 5.5-5.5-3.5 0-5.5 1.8-5.5 5.500z" ${ACCENT}/>`,
);
const bloomLight = svg(
  '<circle cx="12" cy="6" r="2.8"/><circle cx="18" cy="10.5" r="2.8"/><circle cx="15.8" cy="17" r="2.8"/>' +
    '<circle cx="8.2" cy="17" r="2.8"/><circle cx="6" cy="10.5" r="2.8"/>' +
    `<circle cx="12" cy="12.5" r="2.3" ${ACCENT}/>`,
);

// ---------------------------------------------------------------------------------------------
// Public data
// ---------------------------------------------------------------------------------------------

export const recommendationIcons: Readonly<
  Record<ShellTheme, Readonly<Record<RecommendationIconKey, string>>>
> = {
  night: {
    'Plant trees': treeNight,
    'Rooftop solar': panelBatNight,
    Both: treePanelNight,
    'Built shade': ramadaNight,
    'Protect existing canopy': treeLanternNight,
    'Not enough data': ghostQuestionNight,
  },
  light: {
    'Plant trees': treeLight,
    'Rooftop solar': panelSunflowerLight,
    Both: treePanelLight,
    'Built shade': ramadaLight,
    'Protect existing canopy': treeWildflowerLight,
    'Not enough data': seedPacketLight,
  },
};

export const phaseIcons: Readonly<Record<ShellTheme, Readonly<Record<PhaseNumber, string>>>> = {
  night: { 1: crescentNight, 2: halfMoonNight, 3: fullMoonNight },
  light: { 1: seedLight, 2: sproutLight, 3: bloomLight },
};

/** The themed icon for a label. Unknown labels read as "Not enough data". */
export function recommendationIconFor(theme: ShellTheme, label: string): string {
  const set = recommendationIcons[theme];
  return (set as Readonly<Record<string, string>>)[label] ?? set['Not enough data'];
}
