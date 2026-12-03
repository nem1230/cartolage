import { describe, expect, it } from 'vitest';
import { applyTokens, lightTokens, nightMapTokens } from './tokens';
import type { ColorRole, DesignTokens } from './tokens';

const COLOR_ROLES: ColorRole[] = [
  'bg',
  'surface',
  'text',
  'textMuted',
  'accent',
  'border',
  'danger',
  'noData',
  'notice',
  'noticeText',
];
const SPACING_KEYS = ['xs', 'sm', 'md', 'lg', 'xl', '2xl'];
const TYPE_KEYS = ['sm', 'md', 'lg', 'xl', 'display'];
const RADIUS_KEYS = ['sm', 'md', 'lg'];

const themes: [string, DesignTokens][] = [
  ['light', lightTokens],
  ['night', nightMapTokens],
];

describe.each(themes)('%s theme tokens', (_name, tokens) => {
  it('defines every color role (Req 9.1)', () => {
    for (const role of COLOR_ROLES) {
      expect(tokens.color[role]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('defines spacing, type, and radius keys (Req 9.1)', () => {
    expect(Object.keys(tokens.spacing).sort()).toEqual([...SPACING_KEYS].sort());
    expect(Object.keys(tokens.type).sort()).toEqual([...TYPE_KEYS].sort());
    expect(Object.keys(tokens.radius).sort()).toEqual([...RADIUS_KEYS].sort());
    for (const k of TYPE_KEYS) {
      const t = tokens.type[k as keyof DesignTokens['type']];
      expect(t.size).not.toBe('');
      expect(t.lineHeight).not.toBe('');
    }
  });

  it('defines seven distinct palettes with equal step counts', () => {
    const names = ['viridis', 'magma', 'blues', 'cividis', 'oranges', 'warmSand', 'greens'] as const;
    expect(Object.keys(tokens.palettes).sort()).toEqual([...names].sort());
    for (const n of names) {
      expect(tokens.palettes[n]).toHaveLength(5);
      for (const c of tokens.palettes[n]) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    }
    const joined = names.map((n) => tokens.palettes[n].join(','));
    expect(new Set(joined).size).toBe(names.length);
  });

  it('carries the positron and dark basemap URLs (Req 9.2, 3.7)', () => {
    expect(tokens.basemap.lightStyleUrl).toBe('https://tiles.openfreemap.org/styles/positron');
    expect(tokens.basemap.nightStyleUrl).toBe('https://tiles.openfreemap.org/styles/dark');
  });
});

describe.each(themes)('%s theme new token fields (Req 2.1-2.4)', (_name, tokens) => {
  it('extends scales: spacing 2xl, type display, radius lg', () => {
    expect(tokens.spacing['2xl']).toBe('32px');
    expect(tokens.type.display).toEqual({ size: '32px', lineHeight: '38px' });
    expect(tokens.radius.lg).toBe('16px');
  });

  it('has fonts ending in a sans-serif fallback, elevation, blur, and motion', () => {
    expect(tokens.font.display.startsWith("'Bricolage Grotesque'")).toBe(true);
    expect(tokens.font.ui.startsWith("'Inter'")).toBe(true);
    expect(tokens.font.display.endsWith('sans-serif')).toBe(true);
    expect(tokens.font.ui.endsWith('sans-serif')).toBe(true);
    expect(tokens.elevation.card).not.toBe('');
    expect(tokens.elevation.raised).not.toBe('');
    expect(tokens.blur).toBe('12px');
    expect(tokens.motion).toEqual({ fast: '150ms', base: '250ms', slow: '600ms' });
  });

  it('has an 8-color Okabe-Ito categorical palette', () => {
    expect(tokens.categorical).toHaveLength(8);
    for (const c of tokens.categorical) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    expect(new Set(tokens.categorical).size).toBe(8);
  });

  it('has basemap overrides for both themes', () => {
    expect(Object.keys(tokens.basemapOverrides).sort()).toEqual(['light', 'night']);
    expect(Object.keys(tokens.basemapOverrides.light).length).toBeGreaterThan(0);
    expect(Object.keys(tokens.basemapOverrides.night).length).toBeGreaterThan(0);
  });
});

describe('skeleton default neutrals (Req 2.3)', () => {
  it('uses the specified light and night neutrals', () => {
    expect(lightTokens.color).toMatchObject({
      bg: '#f7efe4', surface: '#fffaf3', text: '#2a1f17', textMuted: '#6b5a4c', accent: '#8a4b14',
    });
    expect(nightMapTokens.color).toMatchObject({
      bg: '#1b1420', surface: '#251c2b', text: '#f3e9dc', textMuted: '#bcaea0', accent: '#e0b070',
    });
  });
});

describe('applyTokens', () => {
  function stubElement(): { el: HTMLElement; props: Map<string, string> } {
    const props = new Map<string, string>();
    const stub = {
      style: {
        setProperty: (name: string, value: string): void => {
          props.set(name, value);
        },
      },
    };
    return { el: stub as unknown as HTMLElement, props };
  }

  it('sets --cl-* custom properties for every token group', () => {
    const { el, props } = stubElement();
    applyTokens(el, nightMapTokens);

    expect(props.size).toBeGreaterThan(0);
    for (const name of props.keys()) expect(name.startsWith('--cl-')).toBe(true);

    for (const role of COLOR_ROLES) {
      expect(props.get(`--cl-color-${role}`)).toBe(nightMapTokens.color[role]);
    }
    for (const k of SPACING_KEYS) {
      expect(props.get(`--cl-space-${k}`)).toBe(
        nightMapTokens.spacing[k as keyof DesignTokens['spacing']],
      );
    }
    for (const k of TYPE_KEYS) {
      const t = nightMapTokens.type[k as keyof DesignTokens['type']];
      expect(props.get(`--cl-font-size-${k}`)).toBe(t.size);
      expect(props.get(`--cl-line-height-${k}`)).toBe(t.lineHeight);
    }
    for (const k of RADIUS_KEYS) {
      expect(props.get(`--cl-radius-${k}`)).toBe(
        nightMapTokens.radius[k as keyof DesignTokens['radius']],
      );
    }
    expect(props.get('--cl-palette-viridis-0')).toBe(nightMapTokens.palettes.viridis[0]);
  });

  it('writes font, elevation, blur, motion, notice, and one property per categorical color (Req 2.5)', () => {
    const { el, props } = stubElement();
    applyTokens(el, nightMapTokens);

    expect(props.get('--cl-font-display')).toBe(nightMapTokens.font.display);
    expect(props.get('--cl-font-ui')).toBe(nightMapTokens.font.ui);
    expect(props.get('--cl-elevation-card')).toBe(nightMapTokens.elevation.card);
    expect(props.get('--cl-elevation-raised')).toBe(nightMapTokens.elevation.raised);
    expect(props.get('--cl-blur')).toBe(nightMapTokens.blur);
    expect(props.get('--cl-motion-fast')).toBe('150ms');
    expect(props.get('--cl-motion-base')).toBe('250ms');
    expect(props.get('--cl-motion-slow')).toBe('600ms');
    expect(props.get('--cl-color-notice')).toBe(nightMapTokens.color.notice);
    expect(props.get('--cl-color-noticeText')).toBe(nightMapTokens.color.noticeText);
    nightMapTokens.categorical.forEach((c, i) => {
      expect(props.get(`--cl-categorical-${i}`)).toBe(c);
    });
    expect([...props.keys()].filter((k) => k.startsWith('--cl-categorical-'))).toHaveLength(8);
  });

  it('writes nothing for basemap URLs or overrides (Req 2.5)', () => {
    const { el, props } = stubElement();
    applyTokens(el, lightTokens);
    for (const [name, value] of props) {
      expect(name).not.toMatch(/basemap|style-url/i);
      expect(value).not.toContain('openfreemap');
    }
    const overrideValues = Object.values(lightTokens.basemapOverrides.light).flatMap((o) => Object.values(o));
    for (const v of overrideValues) expect([...props.values()]).not.toContain(v);
  });
});
