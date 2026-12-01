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
];
const SPACING_KEYS = ['xs', 'sm', 'md', 'lg', 'xl'];
const TYPE_KEYS = ['sm', 'md', 'lg', 'xl'];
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

  it('defines five distinct palettes with equal step counts', () => {
    const names = ['viridis', 'magma', 'blues', 'cividis', 'oranges'] as const;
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
});
