import { ORNAMENT_ACCENT_VAR } from './types';
import type { OrnamentAsset, ResolvedOrnamentSet } from './types';

/**
 * Default ornaments. Night is "Boneyard" (bones, cartilage discs, vertebrae, moon, cobweb).
 * Light is "Bloom" (vine, leaf, stem, seed, flower, petal).
 *
 * Drawing rules: 24x24 grid, 2px round strokes, `currentColor`, and at most one accent fill
 * through the accent custom property. Each role in a set has its own silhouette.
 * Generic words only; app-specific motifs belong in app overrides.
 */
const ACCENT = `fill="var(${ORNAMENT_ACCENT_VAR}, currentColor)"`;

function svg(body: string): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" ' +
    'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    `stroke-linejoin="round">${body}</svg>`
  );
}

function asset(body: string, mapSize?: { width: number; height: number }): OrnamentAsset {
  return mapSize === undefined ? { svg: svg(body) } : { svg: svg(body), mapSize };
}

// ---------------------------------------------------------------------------------------------
// Night: Boneyard
// ---------------------------------------------------------------------------------------------

const nightBrandMark = asset(
  '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/>' +
    `<rect x="9.5" y="8" width="5" height="4.5" rx="1.5" ${ACCENT}/>` +
    '<path d="M12 5.5V8M12 12.5V15"/>',
);

const nightThemeToggle = asset(
  `<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z" ${ACCENT}/>`,
);

const nightDivider = asset(
  '<path d="M6 12h12"/>' +
    '<circle cx="4.5" cy="10" r="2"/><circle cx="4.5" cy="14" r="2"/>' +
    '<circle cx="19.5" cy="10" r="2"/><circle cx="19.5" cy="14" r="2"/>',
);

const nightLoader = asset(
  '<path d="M7 7l10 10M17 7L7 17"/>' +
    '<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/>' +
    '<circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/>' +
    `<circle cx="12" cy="12" r="1.6" ${ACCENT}/>`,
);

const nightEmptyState = asset(
  '<path d="M12 21V9M12 15l-5-4M12 12l5-5M7 21h10"/>' +
    '<circle cx="12" cy="7.5" r="1.8"/><circle cx="6.5" cy="10.5" r="1.6"/>' +
    '<circle cx="17.5" cy="6.5" r="1.6"/>',
);

const nightErrorState = asset(
  '<path d="M6.5 17.5L11 13M13 11l4.5-4.5"/>' +
    '<circle cx="5" cy="16" r="1.6"/><circle cx="8" cy="19" r="1.6"/>' +
    '<circle cx="16" cy="5" r="1.6"/><circle cx="19" cy="8" r="1.6"/>' +
    `<path d="M10.5 11.5l1.5 1-1 1.5 1.5 1" ${ACCENT}/>`,
);

const nightLegendSegment = asset(
  '<rect x="1.5" y="7" width="7" height="10" rx="2.5"/>' +
    `<circle cx="12" cy="12" r="1.8" ${ACCENT}/>` +
    '<rect x="15.5" y="7" width="7" height="10" rx="2.5"/>',
);

const nightConnectorPattern = asset(
  '<path d="M3 12h9"/>' +
    '<circle cx="3" cy="10.5" r="1.6"/><circle cx="3" cy="13.5" r="1.6"/>' +
    '<circle cx="12" cy="10.5" r="1.6"/><circle cx="12" cy="13.5" r="1.6"/>' +
    `<circle cx="19" cy="12" r="3" ${ACCENT}/>`,
  { width: 24, height: 24 },
);

const nightClusterMarker = asset(
  '<circle cx="12" cy="12" r="8"/>' +
    `<circle cx="12" cy="4" r="2" ${ACCENT}/><circle cx="12" cy="20" r="2" ${ACCENT}/>` +
    `<circle cx="4" cy="12" r="2" ${ACCENT}/><circle cx="20" cy="12" r="2" ${ACCENT}/>`,
  { width: 36, height: 36 },
);

const nightTooltipCap = asset(
  '<path d="M3 19h18M9.5 14h5"/><circle cx="7" cy="14" r="2.5"/><circle cx="17" cy="14" r="2.5"/>',
);

const nightNoDataHatch = asset(
  '<g stroke-width="1.5">' +
    '<path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19"/>' +
    '<polygon points="16,12 14.83,14.83 12,16 9.17,14.83 8,12 9.17,9.17 12,8 14.83,9.17"/>' +
    '<polygon points="20,12 17.66,17.66 12,20 6.34,17.66 4,12 6.34,6.34 12,4 17.66,6.34"/>' +
    '</g>',
  { width: 24, height: 24 },
);

// ---------------------------------------------------------------------------------------------
// Light: Bloom
// ---------------------------------------------------------------------------------------------

const lightBrandMark = asset(
  '<path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/>' +
    '<path d="M12 15v-5"/>' +
    `<path d="M12 10c0-2 1.5-3 3-3 0 2-1 3-3 3z" ${ACCENT}/>` +
    '<path d="M12 12.5c0-1.5-1-2.3-2.5-2.3 0 1.5.8 2.3 2.5 2.3z"/>',
);

const lightThemeToggle = asset(
  `<circle cx="9" cy="9" r="3" ${ACCENT}/>` +
    '<path d="M9 2.5V4M2.5 9H4M4.6 4.6l1 1M13.4 4.6l-1 1"/>' +
    '<circle cx="17" cy="13.2" r="1.8"/><circle cx="17" cy="18.8" r="1.8"/>' +
    '<circle cx="14.2" cy="16" r="1.8"/><circle cx="19.8" cy="16" r="1.8"/>' +
    '<circle cx="17" cy="16" r="1.2" fill="currentColor"/>',
);

const lightDivider = asset(
  '<path d="M2 14c3-6 6 6 9 0s6-6 9 0c1 2 2 2 2 2"/>' +
    `<path d="M12 11c0-3 2-4.5 4.5-4.5 0 3-1.5 4.5-4.5 4.5z" ${ACCENT}/>`,
);

const lightLoader = asset(
  `<ellipse cx="12" cy="19" rx="4" ry="2.5" ${ACCENT}/>` +
    '<path d="M12 16.5V9"/>' +
    '<path d="M12 11c0-3-2-5-6-5 0 3 2 5 6 5z"/><path d="M12 9c0-3 2-5 6-5 0 3-2 5-6 5z"/>',
);

const lightEmptyState = asset(
  '<path d="M6 11h12l-1.5 10h-9z"/><path d="M5 11h14"/><path d="M9 15h6"/>' +
    '<path d="M8 7h8" stroke-dasharray="1 3"/>',
);

const lightErrorState = asset(
  '<path d="M8 21V12c0-4 6-4 8 0M5 21h10"/>' +
    `<circle cx="16" cy="14.5" r="2.5" ${ACCENT}/>` +
    '<path d="M8 18c-3 0-4-2-4-3 3 0 4 1 4 3z"/>',
);

const lightLegendSegment = asset(
  '<path d="M2 12h20"/>' +
    `<path d="M6 12c0-4 2.5-6 5.5-6 0 4-2.5 6-5.5 6z" ${ACCENT}/>` +
    '<path d="M12.5 12c0 4 2.5 6 5.5 6 0-4-2.5-6-5.5-6z"/>',
);

const lightConnectorPattern = asset(
  '<path d="M0 12c3-5 6 5 12 0s9 5 12 0"/>' +
    `<path d="M8 8c0-3 2-5 5-5 0 3-2 5-5 5z" ${ACCENT}/>`,
  { width: 24, height: 24 },
);

const PETAL_POINTS: ReadonlyArray<readonly [number, number]> = [
  [19, 12],
  [16.95, 16.95],
  [12, 19],
  [7.05, 16.95],
  [5, 12],
  [7.05, 7.05],
  [12, 5],
  [16.95, 7.05],
];

const lightClusterMarker = asset(
  PETAL_POINTS.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.6" ${ACCENT}/>`).join('') +
    '<circle cx="12" cy="12" r="4"/>',
  { width: 36, height: 36 },
);

const lightTooltipCap = asset(
  '<path d="M12 20c-3-2.5-3-9 0-12 3 3 3 9.5 0 12z"/>' +
    '<path d="M12 20c-3-2.5-3-9 0-12 3 3 3 9.5 0 12z" transform="rotate(-40 12 20)"/>' +
    '<path d="M12 20c-3-2.5-3-9 0-12 3 3 3 9.5 0 12z" transform="rotate(40 12 20)"/>',
);

const lightNoDataHatch = asset(
  '<g fill="currentColor" stroke="none">' +
    '<ellipse cx="6" cy="6" rx="1.4" ry="2.2" transform="rotate(30 6 6)"/>' +
    '<ellipse cx="18" cy="6" rx="1.4" ry="2.2" transform="rotate(30 18 6)"/>' +
    '<ellipse cx="12" cy="12" rx="1.4" ry="2.2" transform="rotate(30 12 12)"/>' +
    '<ellipse cx="6" cy="18" rx="1.4" ry="2.2" transform="rotate(30 6 18)"/>' +
    '<ellipse cx="18" cy="18" rx="1.4" ry="2.2" transform="rotate(30 18 18)"/>' +
    '</g>',
  { width: 24, height: 24 },
);

const night: ResolvedOrnamentSet = {
  brandMark: nightBrandMark,
  themeToggleIcon: nightThemeToggle,
  divider: nightDivider,
  loader: nightLoader,
  emptyState: nightEmptyState,
  errorState: nightErrorState,
  legendSegment: nightLegendSegment,
  connectorPattern: nightConnectorPattern,
  clusterMarker: nightClusterMarker,
  tooltipCap: nightTooltipCap,
  noDataHatch: nightNoDataHatch,
};

const light: ResolvedOrnamentSet = {
  brandMark: lightBrandMark,
  themeToggleIcon: lightThemeToggle,
  divider: lightDivider,
  loader: lightLoader,
  emptyState: lightEmptyState,
  errorState: lightErrorState,
  legendSegment: lightLegendSegment,
  connectorPattern: lightConnectorPattern,
  clusterMarker: lightClusterMarker,
  tooltipCap: lightTooltipCap,
  noDataHatch: lightNoDataHatch,
};

/** Skeleton default ornaments: every role is defined for both themes. */
export const defaultOrnaments: Readonly<Record<'light' | 'night', ResolvedOrnamentSet>> = {
  light,
  night,
};
