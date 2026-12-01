import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLeadingTrailingThrottle } from './runtime-push';

describe('createLeadingTrailingThrottle (fake timers)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('applies the first call immediately', () => {
    const calls: number[] = [];
    const t = createLeadingTrailingThrottle((v: number) => calls.push(v), 100);
    t(1);
    expect(calls).toEqual([1]);
  });

  it('never applies two calls less than 100 ms apart', () => {
    const times: number[] = [];
    const t = createLeadingTrailingThrottle((_v: number) => times.push(Date.now()), 100);
    for (let i = 0; i < 50; i++) {
      t(i);
      vi.advanceTimersByTime(7);
    }
    vi.advanceTimersByTime(500);
    expect(times.length).toBeGreaterThan(1);
    for (let i = 1; i < times.length; i++) {
      expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(100);
    }
  });

  it('applies the final value of a burst within 100 ms of the last change', () => {
    const calls: number[] = [];
    const t = createLeadingTrailingThrottle((v: number) => calls.push(v), 100);
    t(1);
    vi.advanceTimersByTime(30);
    t(2);
    vi.advanceTimersByTime(20);
    t(3);
    const lastChangeAt = Date.now();
    expect(calls).toEqual([1]);
    vi.advanceTimersByTime(100);
    expect(calls).toEqual([1, 3]);
    expect(Date.now() - lastChangeAt).toBeLessThanOrEqual(100);
  });

  it('applies a call after the quiet period immediately', () => {
    const calls: number[] = [];
    const t = createLeadingTrailingThrottle((v: number) => calls.push(v), 100);
    t(1);
    vi.advanceTimersByTime(150);
    t(2);
    expect(calls).toEqual([1, 2]);
  });

  it('cancel drops the pending trailing call', () => {
    const calls: number[] = [];
    const t = createLeadingTrailingThrottle((v: number) => calls.push(v), 100);
    t(1);
    t(2);
    t.cancel();
    vi.advanceTimersByTime(500);
    expect(calls).toEqual([1]);
  });
});
