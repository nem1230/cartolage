/**
 * Generic budgeted task runner: call cap, bounded concurrency, per-call timeout,
 * and an overall deadline on an injected clock. No domain vocabulary.
 */

export interface CallBudget {
  /** True and reserves a slot if under the limit; false (no reservation) otherwise. */
  tryReserve(): boolean;
  readonly used: number;
}

export function createCallBudget(max: number): CallBudget {
  let used = 0;
  return {
    tryReserve(): boolean {
      if (used >= max) return false;
      used += 1;
      return true;
    },
    get used(): number {
      return used;
    },
  };
}

export interface BudgetedTask<T> {
  run(signal: AbortSignal): Promise<T>;
}

/** An absolute overall deadline on an injected clock, so tests can use a mock clock. */
export interface Deadline {
  /** Same time base as `now()`. */
  atMs: number;
  now: () => number;
}

export type FailCause = 'error' | 'timeout' | 'deadline';
export type SkipCause = 'budget' | 'deadline' | 'stopped';
/** Task threw, or was aborted by timeout/deadline. */
export type Failed = { failed: true; reason: unknown; cause: FailCause };
/** Task never started. */
export type Skipped = { skipped: true; cause: SkipCause };

export interface RunBudgetedOptions<T> {
  concurrency: number;
  timeoutMs: number;
  budget: CallBudget;
  /** Overall deadline shared by every call in the run. */
  deadline: Deadline;
  /**
   * Inspected for every settled result (including `Failed`). Returning true stops
   * issuing further tasks. Tasks already in flight are allowed to settle.
   */
  shouldStop: (result: T | Failed) => boolean;
}

export interface RunBudgetedResult<T> {
  /** Same length and order as `tasks`. */
  results: (T | Failed | Skipped)[];
  used: number;
  stoppedBy: 'shouldStop' | 'deadline' | null;
  /** The settled result that made `shouldStop` return true; null unless `stoppedBy === 'shouldStop'`. */
  stopResult: (T | Failed) | null;
}

export async function runBudgeted<T>(
  tasks: readonly BudgetedTask<T>[],
  opts: RunBudgetedOptions<T>,
): Promise<RunBudgetedResult<T>> {
  const { concurrency, timeoutMs, budget, deadline, shouldStop } = opts;
  const results: (T | Failed | Skipped)[] = new Array<T | Failed | Skipped>(tasks.length);
  let next = 0;
  let stopRequested = false;
  let deadlineHit = false;
  let stoppedBy: 'shouldStop' | 'deadline' | null = null;
  let stopResult: (T | Failed) | null = null;
  let started = 0;

  const markDeadline = (): void => {
    deadlineHit = true;
    if (stoppedBy === null) stoppedBy = 'deadline';
  };

  const runOne = async (task: BudgetedTask<T>): Promise<T | Failed> => {
    const remaining = deadline.atMs - deadline.now();
    const limitMs = Math.min(timeoutMs, remaining);
    const byDeadline = remaining <= timeoutMs;
    const controller = new AbortController();
    let abortCause = null as 'timeout' | 'deadline' | null;
    const timer = setTimeout(() => {
      abortCause = byDeadline ? 'deadline' : 'timeout';
      if (byDeadline) markDeadline();
      controller.abort();
    }, Math.max(0, limitMs));
    try {
      const value = await task.run(controller.signal);
      if (abortCause !== null) {
        return { failed: true, reason: new Error(`aborted: ${abortCause}`), cause: abortCause };
      }
      return value;
    } catch (reason) {
      const cause: FailCause = abortCause ?? 'error';
      return { failed: true, reason, cause };
    } finally {
      clearTimeout(timer);
    }
  };

  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const index = next++;
      const task = tasks[index] as BudgetedTask<T>;
      if (stopRequested) {
        results[index] = { skipped: true, cause: 'stopped' };
        continue;
      }
      if (deadlineHit || deadline.now() >= deadline.atMs) {
        markDeadline();
        results[index] = { skipped: true, cause: 'deadline' };
        continue;
      }
      if (!budget.tryReserve()) {
        results[index] = { skipped: true, cause: 'budget' };
        continue;
      }
      started += 1;
      const result = await runOne(task);
      results[index] = result;
      if (!stopRequested && shouldStop(result)) {
        stopRequested = true;
        if (stoppedBy === null) {
          stoppedBy = 'shouldStop';
          stopResult = result;
        }
      }
    }
  };

  const workerCount = Math.max(1, Math.min(Math.floor(concurrency), tasks.length));
  await Promise.all(Array.from({ length: tasks.length === 0 ? 0 : workerCount }, () => worker()));

  return { results, used: started, stoppedBy, stopResult };
}
