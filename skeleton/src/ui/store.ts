import { create } from 'zustand';
import type { AreaQuery } from '../area/index';
import { prefersReducedMotion } from './scroll-into-view';

export type ShellTheme = 'light' | 'night';

/** Bottom sheet heights, in the order `cycleSheet` visits them. */
export const SHEET_HEIGHTS = ['peek', 'half', 'full'] as const;
export type SheetHeight = (typeof SHEET_HEIGHTS)[number];

/** peek -> half -> full -> peek. */
export function nextSheetHeight(height: SheetHeight): SheetHeight {
  const i = SHEET_HEIGHTS.indexOf(height);
  return SHEET_HEIGHTS[(i + 1) % SHEET_HEIGHTS.length] ?? 'peek';
}

export interface ShellState {
  /** Current slider weights by factor id. */
  weights: Record<string, number>;
  /** Most recent weights with a positive sum; used for ranking. */
  lastValidWeights: Record<string, number>;
  /** True when every current weight is 0. */
  zeroWeights: boolean;
  selectedId: string | null;
  hoveredId: string | null;
  theme: ShellTheme;
  /** Id of the one registered layer shown on the map; null until resolved. */
  activeLayerId: string | null;
  /** Runtime area chosen by a control; null means use the config's initial area. */
  area: AreaQuery | null;
  /**
   * Collapsed Cards by id, written by the user's toggles. A missing id means the Card's default:
   * expanded, unless the Card is declared `defaultCollapsed` (see `isCardCollapsed`).
   */
  cardCollapsed: Record<string, boolean>;
  /** Bottom sheet height; `peek` on first load. */
  sheetHeight: SheetHeight;
  /** True when the user agent reports `prefers-reduced-motion: reduce`. */
  reducedMotion: boolean;
  /** Writes the opposite of the Card's current state; `defaultCollapsed` is used when it has none. */
  toggleCard: (id: string, defaultCollapsed?: boolean) => void;
  cycleSheet: () => void;
  setReducedMotion: (value: boolean) => void;
  setArea: (area: AreaQuery) => void;
  setWeight: (id: string, value: number) => void;
  resetWeights: (defaults: Record<string, number>) => void;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  setTheme: (theme: ShellTheme) => void;
  setActiveLayer: (id: string | null) => void;
}

/** A Card's effective state: the user's last toggle, else its default (expanded unless declared). */
export function isCardCollapsed(
  cardCollapsed: Readonly<Record<string, boolean>>,
  id: string,
  defaultCollapsed = false,
): boolean {
  return cardCollapsed[id] ?? defaultCollapsed;
}

function hasPositiveWeight(weights: Record<string, number>): boolean {
  return Object.values(weights).some((v) => Number.isFinite(v) && v > 0);
}

function applyWeights(weights: Record<string, number>, previousValid: Record<string, number>) {
  const valid = hasPositiveWeight(weights);
  return {
    weights,
    zeroWeights: !valid,
    lastValidWeights: valid ? weights : previousValid,
  };
}

/** UI state only. Scoring stays pure; ranking is derived from `lastValidWeights`. */
export const useShellStore = create<ShellState>()((set) => ({
  weights: {},
  lastValidWeights: {},
  zeroWeights: false,
  selectedId: null,
  hoveredId: null,
  theme: 'light',
  activeLayerId: null,
  area: null,
  cardCollapsed: {},
  sheetHeight: 'peek',
  // Without matchMedia (node, some test hosts) the safe default is reduced motion.
  reducedMotion: prefersReducedMotion(globalThis),
  toggleCard: (id, defaultCollapsed = false) =>
    set((s) => ({
      cardCollapsed: { ...s.cardCollapsed, [id]: !isCardCollapsed(s.cardCollapsed, id, defaultCollapsed) },
    })),
  cycleSheet: () => set((s) => ({ sheetHeight: nextSheetHeight(s.sheetHeight) })),
  setReducedMotion: (value) => set({ reducedMotion: value }),
  setArea: (area) => set({ area }),
  setWeight: (id, value) =>
    set((s) => applyWeights({ ...s.weights, [id]: value }, s.lastValidWeights)),
  resetWeights: (defaults) => set((s) => applyWeights({ ...defaults }, s.lastValidWeights)),
  select: (id) => set({ selectedId: id }),
  hover: (id) => set({ hoveredId: id }),
  setTheme: (theme) => set({ theme }),
  setActiveLayer: (id) => set({ activeLayerId: id }),
}));

interface MediaQueryListLike {
  matches: boolean;
  addEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
}

/** Keeps `reducedMotion` in sync with the user agent preference. Does nothing without matchMedia. */
function watchReducedMotion(): void {
  const host = globalThis as { matchMedia?: unknown };
  if (typeof host.matchMedia !== 'function') return;
  try {
    const mql = (host.matchMedia as (query: string) => MediaQueryListLike | null | undefined)(
      '(prefers-reduced-motion: reduce)',
    );
    mql?.addEventListener?.('change', (event) => useShellStore.getState().setReducedMotion(event.matches));
  } catch {
    // A host whose matchMedia throws keeps the seeded value.
  }
}

watchReducedMotion();
