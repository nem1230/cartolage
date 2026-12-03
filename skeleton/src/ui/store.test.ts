import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AreaQuery } from '../area/index';
import { useShellStore } from './store';

const defaults = { a: 2, b: 1 };

beforeEach(() => {
  useShellStore.setState({
    weights: {},
    lastValidWeights: {},
    zeroWeights: false,
    selectedId: null,
    hoveredId: null,
    theme: 'light',
    activeLayerId: null,
    area: null,
  });
});

describe('useShellStore', () => {
  it('setWeight updates the weight and lastValidWeights', () => {
    useShellStore.getState().resetWeights(defaults);
    useShellStore.getState().setWeight('a', 5);
    const s = useShellStore.getState();
    expect(s.weights).toEqual({ a: 5, b: 1 });
    expect(s.lastValidWeights).toEqual({ a: 5, b: 1 });
    expect(s.zeroWeights).toBe(false);
  });

  it('resetWeights restores defaults', () => {
    useShellStore.getState().resetWeights(defaults);
    useShellStore.getState().setWeight('a', 9);
    useShellStore.getState().resetWeights(defaults);
    expect(useShellStore.getState().weights).toEqual(defaults);
    expect(useShellStore.getState().zeroWeights).toBe(false);
  });

  it('all-zero weights set zeroWeights and keep lastValidWeights', () => {
    useShellStore.getState().resetWeights(defaults);
    useShellStore.getState().setWeight('a', 0);
    useShellStore.getState().setWeight('b', 0);
    const s = useShellStore.getState();
    expect(s.zeroWeights).toBe(true);
    expect(s.weights).toEqual({ a: 0, b: 0 });
    expect(s.lastValidWeights).toEqual({ a: 0, b: 1 });
  });

  it('recovers from zero weights when a weight becomes positive', () => {
    useShellStore.getState().resetWeights({ a: 0, b: 0 });
    expect(useShellStore.getState().zeroWeights).toBe(true);
    useShellStore.getState().setWeight('b', 3);
    const s = useShellStore.getState();
    expect(s.zeroWeights).toBe(false);
    expect(s.lastValidWeights).toEqual({ a: 0, b: 3 });
  });

  it('select, hover and setTheme update state', () => {
    const st = useShellStore.getState();
    st.select('x');
    st.hover('y');
    st.setTheme('night');
    expect(useShellStore.getState()).toMatchObject({
      selectedId: 'x',
      hoveredId: 'y',
      theme: 'night',
    });
    useShellStore.getState().select(null);
    useShellStore.getState().hover(null);
    expect(useShellStore.getState().selectedId).toBeNull();
    expect(useShellStore.getState().hoveredId).toBeNull();
  });

  it('area starts null and setArea stores it without touching other state', () => {
    expect(useShellStore.getState().area).toBeNull();
    useShellStore.getState().resetWeights(defaults);
    useShellStore.getState().select('s');
    useShellStore.getState().setTheme('night');
    useShellStore.getState().setActiveLayer('x');
    const before = useShellStore.getState();
    const snapshot = {
      weights: before.weights,
      lastValidWeights: before.lastValidWeights,
      zeroWeights: before.zeroWeights,
      selectedId: before.selectedId,
      theme: before.theme,
      activeLayerId: before.activeLayerId,
    };

    const next: AreaQuery = { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' };
    useShellStore.getState().setArea(next);
    expect(useShellStore.getState().area).toEqual(next);
    expect(useShellStore.getState()).toMatchObject(snapshot);
  });

  it('setActiveLayer stores and clears the id without touching weights, selection, or theme', () => {
    useShellStore.getState().resetWeights(defaults);
    useShellStore.getState().select('s');
    useShellStore.getState().setTheme('night');
    const before = useShellStore.getState();
    const snapshot = {
      weights: before.weights,
      lastValidWeights: before.lastValidWeights,
      zeroWeights: before.zeroWeights,
      selectedId: before.selectedId,
      theme: before.theme,
    };

    useShellStore.getState().setActiveLayer('x');
    expect(useShellStore.getState().activeLayerId).toBe('x');
    expect(useShellStore.getState()).toMatchObject(snapshot);

    useShellStore.getState().setActiveLayer(null);
    expect(useShellStore.getState().activeLayerId).toBeNull();
    expect(useShellStore.getState()).toMatchObject(snapshot);
  });
});

// Validates: Requirements 6.3, 6.4, 6.6, 12.5
describe('card and sheet state', () => {
  beforeEach(() => {
    useShellStore.setState({ cardCollapsed: {}, sheetHeight: 'peek' });
  });

  it('starts with every card expanded and the sheet at peek', () => {
    const s = useShellStore.getState();
    expect(s.cardCollapsed).toEqual({});
    expect(s.sheetHeight).toBe('peek');
  });

  it('toggleCard flips one card and leaves others alone', () => {
    useShellStore.getState().toggleCard('a');
    expect(useShellStore.getState().cardCollapsed).toEqual({ a: true });
    useShellStore.getState().toggleCard('b');
    useShellStore.getState().toggleCard('a');
    expect(useShellStore.getState().cardCollapsed).toEqual({ a: false, b: true });
  });

  it('card state survives weight, selection, and theme updates', () => {
    useShellStore.getState().toggleCard('a');
    useShellStore.getState().resetWeights({ x: 1 });
    useShellStore.getState().select('s');
    useShellStore.getState().setTheme('night');
    expect(useShellStore.getState().cardCollapsed).toEqual({ a: true });
  });

  it('cycleSheet goes peek -> half -> full -> peek', () => {
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      useShellStore.getState().cycleSheet();
      seen.push(useShellStore.getState().sheetHeight);
    }
    expect(seen).toEqual(['half', 'full', 'peek', 'half']);
  });
});

describe('reducedMotion seeding', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('seeds from matchMedia and follows change events', async () => {
    let onChange: ((event: { matches: boolean }) => void) | undefined;
    vi.stubGlobal('matchMedia', (query: string) => {
      expect(query).toBe('(prefers-reduced-motion: reduce)');
      return {
        matches: false,
        addEventListener: (_type: string, listener: (event: { matches: boolean }) => void) => {
          onChange = listener;
        },
      };
    });
    vi.resetModules();
    const { useShellStore: fresh } = await import('./store');
    expect(fresh.getState().reducedMotion).toBe(false);
    onChange?.({ matches: true });
    expect(fresh.getState().reducedMotion).toBe(true);
    onChange?.({ matches: false });
    expect(fresh.getState().reducedMotion).toBe(false);
  });

  it('does not throw without matchMedia and defaults to reduced motion', async () => {
    vi.stubGlobal('matchMedia', undefined);
    vi.resetModules();
    const { useShellStore: fresh } = await import('./store');
    expect(fresh.getState().reducedMotion).toBe(true);
  });
});
