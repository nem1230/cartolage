import { describe, expect, it, vi } from 'vitest';
import { createFakeMap } from '../testing/fake-map';
import type { FakeMap } from '../testing/fake-map';
import { createMountScheduler, isStyleNotReadyError } from './mount-scheduler';
import type { MountSchedulerMap } from './mount-scheduler';

// Feature: light-mode-layers-invisible. **Validates: Requirements 2.1, 2.2, 3.1**

const asSchedulerMap = (m: FakeMap): MountSchedulerMap => m as unknown as MountSchedulerMap;
const RETRY = ['styledata', 'sourcedata', 'idle'] as const;
const retryListeners = (m: FakeMap): number => RETRY.reduce((n, t) => n + m.listenerCount(t), 0);

describe('createMountScheduler', () => {
  it('succeeds on the first try and registers no retry listeners', () => {
    const map = createFakeMap();
    const attempt = vi.fn(() => true);
    const s = createMountScheduler(asSchedulerMap(map), attempt);
    s.run();
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(retryListeners(map)).toBe(0);
    s.dispose();
  });

  it('fails first, then succeeds on idle, and stops retrying afterwards', () => {
    const map = createFakeMap();
    let ready = false;
    const attempt = vi.fn(() => ready);
    const s = createMountScheduler(asSchedulerMap(map), attempt);
    s.run();
    expect(attempt).toHaveBeenCalledTimes(1);
    for (const t of RETRY) expect(map.listenerCount(t)).toBe(1);
    map.fire('styledata');
    expect(attempt).toHaveBeenCalledTimes(2);
    ready = true;
    map.fire('idle');
    expect(attempt).toHaveBeenCalledTimes(3);
    // Retry listeners are gone after success; style.load stays bound until dispose().
    expect(retryListeners(map)).toBe(0);
    expect(map.listenerCount('style.load')).toBe(1);
    map.fire('idle');
    map.fire('sourcedata');
    expect(attempt).toHaveBeenCalledTimes(3);
    s.dispose();
  });

  it('dispose() leaves no listeners, including while retrying', () => {
    const map = createFakeMap();
    const s = createMountScheduler(asSchedulerMap(map), () => false);
    s.run();
    expect(retryListeners(map)).toBe(3);
    s.dispose();
    for (const t of [...RETRY, 'style.load']) expect(map.listenerCount(t)).toBe(0);
  });

  it('style.load re-attempts after success and re-arms retries when the new style is not ready', () => {
    const map = createFakeMap();
    let ready = true;
    const attempt = vi.fn(() => ready);
    const s = createMountScheduler(asSchedulerMap(map), attempt);
    s.run();
    expect(retryListeners(map)).toBe(0);
    ready = false;
    map.resetStyle(); // fires style.load
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(retryListeners(map)).toBe(3);
    ready = true;
    map.fire('sourcedata');
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(retryListeners(map)).toBe(0);
    s.dispose();
  });

  it('run() twice does not double-register listeners', () => {
    const map = createFakeMap();
    const s = createMountScheduler(asSchedulerMap(map), () => false);
    s.run();
    s.run();
    expect(map.listenerCount('style.load')).toBe(1);
    for (const t of RETRY) expect(map.listenerCount(t)).toBe(1);
    s.dispose();
  });

  it('rethrows errors the attempt throws and does not swallow them', () => {
    const map = createFakeMap();
    const boom = new Error('boom');
    const s = createMountScheduler(asSchedulerMap(map), () => {
      throw boom;
    });
    expect(() => s.run()).toThrow(boom);
    s.dispose();
  });
});

describe('isStyleNotReadyError', () => {
  it('matches the MapLibre message', () => {
    expect(isStyleNotReadyError(new Error('Style is not done loading'))).toBe(true);
    expect(isStyleNotReadyError(new Error('Error: Style is not done loading.'))).toBe(true);
  });

  it('matches nothing else', () => {
    expect(isStyleNotReadyError(new Error('Layer "x" already exists.'))).toBe(false);
    expect(isStyleNotReadyError(new Error(''))).toBe(false);
    expect(isStyleNotReadyError('Style is not done loading')).toBe(false);
    expect(isStyleNotReadyError(null)).toBe(false);
    expect(isStyleNotReadyError(undefined)).toBe(false);
    expect(isStyleNotReadyError({ message: 'Style is not done loading' })).toBe(false);
  });
});
