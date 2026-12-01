import { beforeEach, describe, expect, it } from 'vitest';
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
