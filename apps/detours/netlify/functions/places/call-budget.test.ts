import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCallBudget,
  runBudgeted,
  type BudgetedTask,
  type Deadline,
  type Failed,
  type Skipped,
} from './call-budget';

const clockDeadline = (afterMs: number): Deadline => ({ atMs: Date.now() + afterMs, now: () => Date.now() });

/** Resolves with `value` after `delayMs`, ignoring the abort signal. */
const delayed = (value: string, delayMs: number): BudgetedTask<string> => ({
  run: () => new Promise((resolve) => setTimeout(() => resolve(value), delayMs)),
});

/** Never settles on its own; rejects when aborted. */
const hangUntilAborted = (): BudgetedTask<string> => ({
  run: (signal) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }),
});

const isSkipped = (r: unknown): r is Skipped => typeof r === 'object' && r !== null && 'skipped' in r;
const isFailed = (r: unknown): r is Failed => typeof r === 'object' && r !== null && 'failed' in r;

describe('runBudgeted', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stops issuing tasks when shouldStop returns true', async () => {
    const tasks = [delayed('a', 0), delayed('stop', 0), delayed('c', 0)];
    const promise = runBudgeted(tasks, {
      concurrency: 1,
      timeoutMs: 1000,
      budget: createCallBudget(10),
      deadline: clockDeadline(10_000),
      shouldStop: (r) => r === 'stop',
    });
    await vi.advanceTimersByTimeAsync(10);
    const out = await promise;

    expect(out.results[0]).toBe('a');
    expect(out.results[1]).toBe('stop');
    expect(out.results[2]).toEqual({ skipped: true, cause: 'stopped' });
    expect(out.stoppedBy).toBe('shouldStop');
    expect(out.stopResult).toBe('stop');
    expect(out.used).toBe(2);
  });

  it('fails in-flight tasks and skips later ones when the deadline passes', async () => {
    const tasks = [hangUntilAborted(), hangUntilAborted(), delayed('c', 0), delayed('d', 0)];
    const promise = runBudgeted(tasks, {
      concurrency: 2,
      timeoutMs: 5000,
      budget: createCallBudget(10),
      deadline: clockDeadline(100),
      shouldStop: () => false,
    });
    await vi.advanceTimersByTimeAsync(100);
    const out = await promise;

    expect(out.results[0]).toMatchObject({ failed: true, cause: 'deadline' });
    expect(out.results[1]).toMatchObject({ failed: true, cause: 'deadline' });
    expect(out.results[2]).toEqual({ skipped: true, cause: 'deadline' });
    expect(out.results[3]).toEqual({ skipped: true, cause: 'deadline' });
    expect(out.stoppedBy).toBe('deadline');
    expect(out.stopResult).toBeNull();
    expect(out.used).toBe(2);
  });

  it('skips a suffix of the queue as budget when the call budget is exhausted', async () => {
    const tasks = [delayed('a', 0), delayed('b', 0), delayed('c', 0), delayed('d', 0), delayed('e', 0)];
    const budget = createCallBudget(2);
    const promise = runBudgeted(tasks, {
      concurrency: 2,
      timeoutMs: 1000,
      budget,
      deadline: clockDeadline(10_000),
      shouldStop: () => false,
    });
    await vi.advanceTimersByTimeAsync(10);
    const out = await promise;

    expect(out.results.slice(0, 2)).toEqual(['a', 'b']);
    expect(out.results.slice(2)).toEqual([
      { skipped: true, cause: 'budget' },
      { skipped: true, cause: 'budget' },
      { skipped: true, cause: 'budget' },
    ]);
    expect(out.used).toBe(2);
    expect(budget.used).toBe(2);
    expect(out.stoppedBy).toBeNull();
  });

  it('reports Failed("timeout") when the per-call timeout is shorter than the deadline', async () => {
    const promise = runBudgeted([hangUntilAborted(), delayed('b', 0)], {
      concurrency: 1,
      timeoutMs: 50,
      budget: createCallBudget(10),
      deadline: clockDeadline(10_000),
      shouldStop: () => false,
    });
    await vi.advanceTimersByTimeAsync(60);
    const out = await promise;

    expect(out.results[0]).toMatchObject({ failed: true, cause: 'timeout' });
    expect(out.results[1]).toBe('b');
    expect(out.stoppedBy).toBeNull();
    expect(out.used).toBe(2);
  });

  it('keeps the concurrency slot of an aborted task until it settles', async () => {
    let inFlight = 0;
    let peak = 0;
    // Ignores the abort signal and settles 500 ms after starting; timeout is 50 ms.
    const slow = (value: string): BudgetedTask<string> => ({
      run: () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        return new Promise((resolve) =>
          setTimeout(() => {
            inFlight -= 1;
            resolve(value);
          }, 500),
        );
      },
    });
    const tasks = [slow('a'), slow('b'), slow('c'), slow('d'), slow('e'), slow('f')];
    const promise = runBudgeted(tasks, {
      concurrency: 2,
      timeoutMs: 50,
      budget: createCallBudget(10),
      deadline: clockDeadline(60_000),
      shouldStop: () => false,
    });
    await vi.advanceTimersByTimeAsync(5000);
    const out = await promise;

    expect(peak).toBeLessThanOrEqual(2);
    expect(out.results.every((r) => isFailed(r) && r.cause === 'timeout')).toBe(true);
    expect(out.used).toBe(6);
  });

  it('counts used as the number of started tasks, excluding skipped ones', async () => {
    const tasks = [delayed('a', 0), delayed('stop', 0), delayed('c', 0), delayed('d', 0)];
    const budget = createCallBudget(3);
    const promise = runBudgeted(tasks, {
      concurrency: 1,
      timeoutMs: 1000,
      budget,
      deadline: clockDeadline(10_000),
      shouldStop: (r) => r === 'stop',
    });
    await vi.advanceTimersByTimeAsync(10);
    const out = await promise;

    const started = out.results.filter((r) => !isSkipped(r)).length;
    expect(out.used).toBe(started);
    expect(out.used).toBe(2);
    expect(budget.used).toBe(2);
  });
});
