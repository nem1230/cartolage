import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';

// `react-dom` is not resolvable from `skeleton/`, so the connected component is exercised by calling
// the function components directly. Two seams stand in for React's render phase:
//  - `useContext` reads the value a provider element carries (React 19: the context is its own provider);
//  - `useShellStore` reads the real store's current state (no React subscription needed).
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, useContext: (ctx: unknown) => (ctx as { _currentValue: unknown })._currentValue };
});
vi.mock('../store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store')>();
  const useShellStore = Object.assign(
    <T,>(selector: (s: ReturnType<typeof actual.useShellStore.getState>) => T): T =>
      selector(actual.useShellStore.getState()),
    actual.useShellStore,
  );
  return { ...actual, useShellStore };
});

import { useShellStore } from '../store';
import { defaultOrnaments } from './defaults';
import { Ornament, OrnamentProvider, OrnamentView } from './Ornament';
import { ORNAMENT_ROLES } from './types';
import type { OrnamentAsset, OrnamentRole, OrnamentSets } from './types';

// Validates: Requirements 24.4, 24.10

interface ContextLike {
  _currentValue: unknown;
}

/** Runs `render` with `ornaments` provided, the way a mounted `OrnamentProvider` would. */
function withProvider<T>(ornaments: Partial<OrnamentSets> | undefined, render: () => T): T {
  const provider = OrnamentProvider({ ornaments }) as ReactElement<{ value: unknown }>;
  const ctx = provider.type as unknown as ContextLike;
  const previous = ctx._currentValue;
  ctx._currentValue = provider.props.value;
  try {
    return render();
  } finally {
    ctx._currentValue = previous;
  }
}

interface Rendered {
  props: Record<string, unknown>;
  html: string;
}

/** Calls `Ornament`, then expands the `OrnamentView` it returns into the DOM element it renders. */
function renderOrnament(role: OrnamentRole, className?: string): Rendered {
  const view = Ornament({ role, className });
  expect(view.type).toBe(OrnamentView);
  const span = OrnamentView(view.props as Parameters<typeof OrnamentView>[0]);
  const props = span.props as Record<string, unknown>;
  const inner = props['dangerouslySetInnerHTML'] as { __html: string };
  return { props, html: inner.__html };
}

const custom: OrnamentAsset = { svg: '<svg viewBox="0 0 24 24"><path d="M2 12h20"/></svg>' };

afterEach(() => {
  useShellStore.getState().setTheme('light');
});

describe('Ornament', () => {
  it.each(ORNAMENT_ROLES)('%s: is aria-hidden, not focusable, and adds no accessible name', (role) => {
    const { props, html } = renderOrnament(role);
    expect(props['aria-hidden']).toBe('true');
    expect(props['tabIndex']).toBeUndefined();
    expect(props['tabindex']).toBeUndefined();
    expect(props['aria-label']).toBeUndefined();
    expect(props['aria-labelledby']).toBeUndefined();
    expect(props['title']).toBeUndefined();
    expect(props['role']).toBeUndefined();
    expect(props['data-ornament-role']).toBe(role);
    // The inner svg is hidden too, and carries no tabindex, title, or label of its own.
    expect(html).toMatch(/^<svg\b[^>]*aria-hidden="true"/);
    expect(html).toContain('focusable="false"');
    expect(html).not.toMatch(/tabindex|aria-label|<title|<desc/i);
  });

  it.each(['light', 'night'] as const)('uses the %s theme asset from the store', (theme) => {
    useShellStore.getState().setTheme(theme);
    for (const role of ORNAMENT_ROLES) {
      const { html } = renderOrnament(role);
      expect(html.replace(/\s*aria-hidden="true" focusable="false"/, '')).toBe(
        defaultOrnaments[theme][role].svg.trim(),
      );
    }
  });

  it('adds the caller class after cl-ornament', () => {
    expect(renderOrnament('divider', 'my-class').props['className']).toBe('cl-ornament my-class');
    expect(renderOrnament('divider').props['className']).toBe('cl-ornament');
  });

  it('uses an app override from OrnamentProvider for that role and theme only', () => {
    useShellStore.getState().setTheme('night');
    const overrides: Partial<OrnamentSets> = { night: { divider: custom } };

    const divider = withProvider(overrides, () => renderOrnament('divider'));
    expect(divider.html).toContain('<path d="M2 12h20"/>');
    expect(divider.props['aria-hidden']).toBe('true');
    expect(divider.props['tabIndex']).toBeUndefined();

    // Roles the app did not supply keep the skeleton default.
    const loader = withProvider(overrides, () => renderOrnament('loader'));
    expect(loader.html).not.toContain('M2 12h20');

    // An override for the other theme is ignored.
    useShellStore.getState().setTheme('light');
    const lightDivider = withProvider(overrides, () => renderOrnament('divider'));
    expect(lightDivider.html).not.toContain('M2 12h20');
  });

  it('falls back to the default asset when the override is unusable', () => {
    useShellStore.getState().setTheme('light');
    const bad: Partial<OrnamentSets> = {
      light: {
        divider: { svg: '' },
        loader: { svg: '<svg><script>x()</script></svg>' },
        brandMark: { svg: '<svg onload="x()"></svg>' },
        emptyState: { svg: '<div></div>' },
      },
    };
    for (const role of ['divider', 'loader', 'brandMark', 'emptyState'] as const) {
      const out = withProvider(bad, () => renderOrnament(role));
      expect(out.html.replace(/\s*aria-hidden="true" focusable="false"/, '')).toBe(
        defaultOrnaments.light[role].svg.trim(),
      );
    }
  });

  it('uses defaults when there is no provider value', () => {
    useShellStore.getState().setTheme('night');
    const out = withProvider(undefined, () => renderOrnament('divider'));
    expect(out.html.replace(/\s*aria-hidden="true" focusable="false"/, '')).toBe(
      defaultOrnaments.night.divider.svg.trim(),
    );
  });
});
