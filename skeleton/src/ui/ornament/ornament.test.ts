import { describe, expect, it } from 'vitest';
import { defaultOrnaments } from './defaults';
import { OrnamentView, decorateSvg } from './Ornament';
import { isUsableSvg, resolveOrnaments } from './resolve';
import { ORNAMENT_ROLES } from './types';
import type { OrnamentAsset, OrnamentRole } from './types';

// Validates: Requirements 24.1, 24.2, 24.3, 24.4, 24.10, 22.4

const THEMES = ['light', 'night'] as const;

describe('default ornaments', () => {
  it('defines exactly the 11 roles', () => {
    expect([...ORNAMENT_ROLES].sort()).toEqual(
      [
        'brandMark',
        'themeToggleIcon',
        'divider',
        'loader',
        'emptyState',
        'errorState',
        'legendSegment',
        'connectorPattern',
        'clusterMarker',
        'tooltipCap',
        'noDataHatch',
      ].sort(),
    );
    for (const theme of THEMES) {
      expect(Object.keys(defaultOrnaments[theme]).sort()).toEqual([...ORNAMENT_ROLES].sort());
    }
  });

  it.each(THEMES)('%s: every asset is a safe 24x24 inline SVG with currentColor', (theme) => {
    for (const role of ORNAMENT_ROLES) {
      const { svg } = defaultOrnaments[theme][role];
      expect(isUsableSvg(svg), `${theme}/${role}`).toBe(true);
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('currentColor');
      expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });

  it.each(THEMES)('%s: each role has a distinct silhouette (distinct markup)', (theme) => {
    const markup = ORNAMENT_ROLES.map((role) => defaultOrnaments[theme][role].svg);
    expect(new Set(markup).size).toBe(ORNAMENT_ROLES.length);
  });

  it('light and night sets differ for every role', () => {
    for (const role of ORNAMENT_ROLES) {
      expect(defaultOrnaments.light[role].svg).not.toBe(defaultOrnaments.night[role].svg);
    }
  });

  it('map ornament roles carry a map size', () => {
    for (const theme of THEMES) {
      for (const role of ['connectorPattern', 'clusterMarker', 'noDataHatch'] as const) {
        const size = defaultOrnaments[theme][role].mapSize;
        expect(size?.width).toBeGreaterThan(0);
        expect(size?.height).toBeGreaterThan(0);
      }
    }
  });
});

describe('resolveOrnaments', () => {
  const custom: OrnamentAsset = { svg: '<svg viewBox="0 0 24 24"><path d="M0 0h24"/></svg>' };

  it('returns defaults when no override is given', () => {
    for (const theme of THEMES) {
      expect(resolveOrnaments(theme)).toEqual(defaultOrnaments[theme]);
    }
  });

  it('uses the app entry for overridden roles and defaults for the rest', () => {
    const resolved = resolveOrnaments('night', { night: { divider: custom } });
    expect(resolved.divider).toBe(custom);
    for (const role of ORNAMENT_ROLES.filter((r) => r !== 'divider')) {
      expect(resolved[role]).toBe(defaultOrnaments.night[role]);
    }
  });

  it('applies overrides only to the matching theme', () => {
    const resolved = resolveOrnaments('light', { night: { divider: custom } });
    expect(resolved.divider).toBe(defaultOrnaments.light.divider);
  });

  it('falls back to the default for empty or unsafe app entries', () => {
    const bad: Partial<Record<OrnamentRole, OrnamentAsset>> = {
      divider: { svg: '' },
      loader: { svg: '<svg><script>x()</script></svg>' },
      brandMark: { svg: '<svg onload="x()"></svg>' },
      emptyState: { svg: '<div></div>' },
    };
    const resolved = resolveOrnaments('light', { light: bad });
    for (const role of Object.keys(bad) as OrnamentRole[]) {
      expect(resolved[role]).toBe(defaultOrnaments.light[role]);
    }
  });
});

describe('OrnamentView', () => {
  it('renders an aria-hidden wrapper with no focusable or labelling props', () => {
    const el = OrnamentView({ asset: defaultOrnaments.night.divider, role: 'divider' });
    const props = el.props as Record<string, unknown>;
    expect(props['aria-hidden']).toBe('true');
    expect(props['tabIndex']).toBeUndefined();
    expect(props['aria-label']).toBeUndefined();
    expect(props['aria-labelledby']).toBeUndefined();
    expect(props['role']).toBeUndefined();
    expect(props['className']).toBe('cl-ornament');
  });

  it('marks the inner svg aria-hidden and not focusable, replacing app-supplied values', () => {
    const out = decorateSvg('<svg viewBox="0 0 24 24" focusable="true" tabindex="0" aria-hidden="false"><path/></svg>');
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('focusable="false"');
    expect(out).not.toMatch(/tabindex/i);
    expect(out.match(/aria-hidden/g)).toHaveLength(1);
  });
});
