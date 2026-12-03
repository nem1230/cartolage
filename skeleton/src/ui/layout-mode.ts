import { useEffect, useState } from 'react';

/** `cards`: floating Cards (viewport >= 768 CSS px). `sheet`: one Bottom_Sheet (narrower). */
export type LayoutMode = 'cards' | 'sheet';

/** Matches viewports narrower than 768 CSS px. Keep in step with the breakpoint in shell.css. */
export const SHEET_QUERY = '(max-width: 767.98px)';

export function layoutModeFor(narrow: boolean): LayoutMode {
  return narrow ? 'sheet' : 'cards';
}

interface MediaQueryListLike {
  matches: boolean;
  addEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
  removeEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
}

function queryList(): MediaQueryListLike | null {
  const host = globalThis as { matchMedia?: unknown };
  if (typeof host.matchMedia !== 'function') return null;
  try {
    return (host.matchMedia as (query: string) => MediaQueryListLike | null | undefined)(SHEET_QUERY) ?? null;
  } catch {
    return null;
  }
}

/**
 * Current layout mode, following the viewport width live. Hosts without `matchMedia` get `cards`.
 * Only the mode changes on a crossing; weights, selection, and collections live in stores.
 */
export function useLayoutMode(): LayoutMode {
  const [narrow, setNarrow] = useState<boolean>(() => queryList()?.matches === true);
  useEffect(() => {
    const mql = queryList();
    if (mql === null) return undefined;
    const onChange = (event: { matches: boolean }): void => setNarrow(event.matches);
    setNarrow(mql.matches);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);
  return layoutModeFor(narrow);
}
