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
  | 'noData';

export type PaletteName = 'viridis' | 'magma' | 'blues' | 'cividis' | 'oranges';

export interface DesignTokens {
  color: Record<ColorRole, string>;
  spacing: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', string>;
  type: Record<'sm' | 'md' | 'lg' | 'xl', { size: string; lineHeight: string }>;
  radius: Record<'sm' | 'md' | 'lg', string>;
  palettes: Record<PaletteName, readonly string[]>;
  basemap: { lightStyleUrl: string; nightStyleUrl: string };
}

const BASEMAP = {
  lightStyleUrl: 'https://tiles.openfreemap.org/styles/positron',
  nightStyleUrl: 'https://tiles.openfreemap.org/styles/dark',
} as const;

const SHARED = {
  spacing: { xs: '4px', sm: '8px', md: '12px', lg: '16px', xl: '24px' },
  type: {
    sm: { size: '12px', lineHeight: '16px' },
    md: { size: '14px', lineHeight: '20px' },
    lg: { size: '18px', lineHeight: '26px' },
    xl: { size: '24px', lineHeight: '32px' },
  },
  radius: { sm: '4px', md: '8px', lg: '12px' },
  palettes: {
    // Color-blind-safe sequential palettes (viridis, magma, ColorBrewer Blues), low to high.
    viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
    magma: ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf'],
    blues: ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'],
    // cividis (color-vision-deficiency optimized) and ColorBrewer Oranges.
    cividis: ['#00204d', '#31446b', '#7c7b78', '#bcaf6f', '#ffea46'],
    oranges: ['#feedde', '#fdbe85', '#fd8d3c', '#e6550d', '#a63603'],
  },
} as const;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export const lightTokens: DesignTokens = {
  color: {
    bg: '#f7f7f5',
    surface: '#ffffff',
    text: '#1c1c1e',
    textMuted: '#5c5c63',
    accent: '#1d4ed8',
    border: '#d4d4d8',
    danger: '#b91c1c',
    noData: '#c8c8cc',
  },
  ...clone(SHARED),
  basemap: { ...BASEMAP },
};

export const nightMapTokens: DesignTokens = {
  color: {
    bg: '#0f1419',
    surface: '#1a212b',
    text: '#e8eaed',
    textMuted: '#a0a7b2',
    accent: '#7aa7ff',
    border: '#2f3846',
    danger: '#ff8a80',
    noData: '#4a5260',
  },
  ...clone(SHARED),
  basemap: { ...BASEMAP },
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function mergeValue(base: unknown, override: unknown): unknown {
  if (override === undefined) return clone(base);
  if (isPlainObject(base) && isPlainObject(override)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(base)) out[key] = mergeValue(base[key], override[key]);
    for (const key of Object.keys(override)) {
      if (!(key in base) && override[key] !== undefined) out[key] = clone(override[key]);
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
}
