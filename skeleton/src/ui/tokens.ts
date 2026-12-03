export type DeepPartial<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;

export type ColorRole =
  | 'bg'
  | 'surface'
  | 'text'
  | 'textMuted'
  | 'accent'
  | 'border'
  | 'danger'
  | 'noData'
  | 'notice'
  | 'noticeText';

export type PaletteName =
  | 'viridis'
  | 'magma'
  | 'blues'
  | 'cividis'
  | 'oranges'
  | 'warmSand'
  | 'greens';

export interface FontTokens {
  /** Headings and Card titles. Ends in a system sans-serif fallback. */
  display: string;
  /** Body and UI text. Ends in a system sans-serif fallback. */
  ui: string;
}

export interface ElevationTokens {
  card: string;
  raised: string;
}

export interface MotionTokens {
  fast: '150ms';
  base: '250ms';
  slow: '600ms';
}

/** Eight categorical colors, one per index. */
export type CategoricalPalette = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

/** Basemap layer id -> paint property -> value. Applied with `setPaintProperty` on `style.load`. */
export type BasemapOverrides = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export interface DesignTokens {
  color: Record<ColorRole, string>;
  spacing: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl', string>;
  type: Record<'sm' | 'md' | 'lg' | 'xl' | 'display', { size: string; lineHeight: string }>;
  radius: Record<'sm' | 'md' | 'lg', string>;
  palettes: Record<PaletteName, readonly string[]>;
  categorical: CategoricalPalette;
  font: FontTokens;
  elevation: ElevationTokens;
  /** Backdrop blur radius for glass surfaces, e.g. `12px`. */
  blur: string;
  motion: MotionTokens;
  basemap: { lightStyleUrl: string; nightStyleUrl: string };
  basemapOverrides: { light: BasemapOverrides; night: BasemapOverrides };
}

const BASEMAP = {
  lightStyleUrl: 'https://tiles.openfreemap.org/styles/positron',
  nightStyleUrl: 'https://tiles.openfreemap.org/styles/dark',
} as const;

const SYSTEM_SANS =
  "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

const SHARED = {
  spacing: { xs: '4px', sm: '8px', md: '12px', lg: '16px', xl: '24px', '2xl': '32px' },
  type: {
    sm: { size: '12px', lineHeight: '16px' },
    md: { size: '14px', lineHeight: '20px' },
    lg: { size: '18px', lineHeight: '26px' },
    xl: { size: '24px', lineHeight: '32px' },
    display: { size: '32px', lineHeight: '38px' },
  },
  radius: { sm: '4px', md: '8px', lg: '16px' },
  palettes: {
    // Color-blind-safe sequential palettes (viridis, magma, ColorBrewer Blues), low to high.
    viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
    magma: ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf'],
    blues: ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'],
    // cividis (color-vision-deficiency optimized) and ColorBrewer Oranges.
    cividis: ['#00204d', '#31446b', '#7c7b78', '#bcaf6f', '#ffea46'],
    oranges: ['#feedde', '#fdbe85', '#fd8d3c', '#e6550d', '#a63603'],
    // Light sand to deep terracotta (YlOrBr-like) and ColorBrewer Greens.
    warmSand: ['#f6ead3', '#ecc98a', '#d9944f', '#b5602c', '#7a3416'],
    greens: ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'],
  },
  // Okabe-Ito color-blind-safe categorical palette.
  categorical: [
    '#E69F00',
    '#56B4E9',
    '#009E73',
    '#F0E442',
    '#0072B2',
    '#D55E00',
    '#CC79A7',
    '#000000',
  ],
  font: {
    display: `'Bricolage Grotesque', ${SYSTEM_SANS}`,
    ui: `'Inter', ${SYSTEM_SANS}`,
  },
  blur: '12px',
  motion: { fast: '150ms', base: '250ms', slow: '600ms' },
} as const;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Reads an own property only; inherited members (`constructor`, `toString`, ...) read as `undefined`. */
function ownValue(obj: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

/** Defines `key` as an ordinary own data property, so `__proto__` never touches the prototype. */
function setOwn(obj: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
}

/** Deep copy of plain objects and arrays. Keys with `undefined` values are dropped, as in JSON. */
function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v: unknown) => clone(v)) as T;
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const v = value[key];
      if (v !== undefined) setOwn(out, key, clone(v));
    }
    return out as T;
  }
  return value;
}

/** Low-chroma basemap tweaks keyed by OpenFreeMap Positron layer id. */
const LIGHT_BASEMAP_OVERRIDES: BasemapOverrides = {
  background: { 'background-color': '#f2e8d8' },
  water: { 'fill-color': '#a9d3d6' },
  park: { 'fill-color': '#cfdcc0' },
  landcover_wood: { 'fill-color': '#c8d6b8' },
  landuse_residential: { 'fill-color': '#eee2cf' },
};

/** Night tweaks keyed by OpenFreeMap Dark layer id: background shifted toward plum. */
const NIGHT_BASEMAP_OVERRIDES: BasemapOverrides = {
  background: { 'background-color': '#1d1622' },
  water: { 'fill-color': '#1d2433' },
  landuse_park: { 'fill-color': '#1f2420' },
  landuse_residential: { 'fill-color': '#221a29' },
};

export const lightTokens: DesignTokens = {
  color: {
    bg: '#f7efe4',
    surface: '#fffaf3',
    text: '#2a1f17',
    textMuted: '#6b5a4c',
    accent: '#8a4b14',
    border: '#8c7a6b',
    danger: '#b91c1c',
    noData: '#c9bba9',
    notice: '#e6eef2',
    noticeText: '#1f2d3a',
  },
  ...clone(SHARED),
  elevation: {
    card: '0 8px 24px rgb(0 0 0 / 0.12)',
    raised: '0 4px 12px rgb(0 0 0 / 0.18)',
  },
  basemap: { ...BASEMAP },
  basemapOverrides: { light: clone(LIGHT_BASEMAP_OVERRIDES), night: clone(NIGHT_BASEMAP_OVERRIDES) },
};

export const nightMapTokens: DesignTokens = {
  color: {
    bg: '#1b1420',
    surface: '#251c2b',
    text: '#f3e9dc',
    textMuted: '#bcaea0',
    accent: '#e0b070',
    border: '#8a7893',
    danger: '#ff8a80',
    noData: '#5a4d63',
    notice: '#2a3340',
    noticeText: '#e6edf5',
  },
  ...clone(SHARED),
  elevation: {
    card: '0 12px 32px rgb(0 0 0 / 0.5)',
    raised: '0 6px 16px rgb(0 0 0 / 0.55)',
  },
  basemap: { ...BASEMAP },
  basemapOverrides: { light: clone(LIGHT_BASEMAP_OVERRIDES), night: clone(NIGHT_BASEMAP_OVERRIDES) },
};

function mergeValue(base: unknown, override: unknown): unknown {
  if (override === undefined) return clone(base);
  if (isPlainObject(base) && isPlainObject(override)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(base)) {
      const merged = mergeValue(base[key], ownValue(override, key));
      if (merged !== undefined) setOwn(out, key, merged);
    }
    for (const key of Object.keys(override)) {
      const v = override[key];
      if (!Object.hasOwn(base, key) && v !== undefined) setOwn(out, key, clone(v));
    }
    return out;
  }
  return clone(override);
}

/** Pure deep merge. Arrays and primitives in `override` replace the base value. */
export function mergeTokens(base: DesignTokens, override?: DeepPartial<DesignTokens>): DesignTokens {
  if (override === undefined) return clone(base);
  return mergeValue(base, override) as DesignTokens;
}

/** Writes tokens as `--cl-*` CSS custom properties on `el`. */
export function applyTokens(el: HTMLElement, tokens: DesignTokens): void {
  const set = (name: string, value: string): void => {
    el.style.setProperty(`--cl-${name}`, value);
  };
  for (const [k, v] of Object.entries(tokens.color)) set(`color-${k}`, v);
  for (const [k, v] of Object.entries(tokens.spacing)) set(`space-${k}`, v);
  for (const [k, v] of Object.entries(tokens.type)) {
    set(`font-size-${k}`, v.size);
    set(`line-height-${k}`, v.lineHeight);
  }
  for (const [k, v] of Object.entries(tokens.radius)) set(`radius-${k}`, v);
  for (const [name, colors] of Object.entries(tokens.palettes)) {
    colors.forEach((c, i) => set(`palette-${name}-${i}`, c));
  }
  tokens.categorical.forEach((c, i) => set(`categorical-${i}`, c));
  set('font-display', tokens.font.display);
  set('font-ui', tokens.font.ui);
  set('elevation-card', tokens.elevation.card);
  set('elevation-raised', tokens.elevation.raised);
  set('blur', tokens.blur);
  set('motion-fast', tokens.motion.fast);
  set('motion-base', tokens.motion.base);
  set('motion-slow', tokens.motion.slow);
  // Basemap style URLs and basemapOverrides are read from merged tokens by the map shell; no CSS property.
}
