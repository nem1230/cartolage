import { create } from 'zustand';
import type { AreaQuery } from '../area/index';

export type ShellTheme = 'light' | 'night';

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
  setArea: (area: AreaQuery) => void;
  setWeight: (id: string, value: number) => void;
  resetWeights: (defaults: Record<string, number>) => void;
  select: (id: string | null) => void;
  hover: (id: string | null) => void;
  setTheme: (theme: ShellTheme) => void;
  setActiveLayer: (id: string | null) => void;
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
  setArea: (area) => set({ area }),
  setWeight: (id, value) =>
    set((s) => applyWeights({ ...s.weights, [id]: value }, s.lastValidWeights)),
  resetWeights: (defaults) => set((s) => applyWeights({ ...defaults }, s.lastValidWeights)),
  select: (id) => set({ selectedId: id }),
  hover: (id) => set({ hoveredId: id }),
  setTheme: (theme) => set({ theme }),
  setActiveLayer: (id) => set({ activeLayerId: id }),
}));
