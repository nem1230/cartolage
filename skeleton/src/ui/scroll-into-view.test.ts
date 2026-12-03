import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arbScrollTarget } from '../testing/scroll-target';
import {
  prefersReducedMotion,
  scrollIntoViewIfPresent,
  scrollOptionsFor,
} from './scroll-into-view';
import { useShellStore } from './store';

const QUERY = '(prefers-reduced-motion: reduce)';

function fakeHost(matches: boolean) {
  const matchMedia = vi.fn((_query: string) => ({ matches }));
  return { host: { matchMedia }, matchMedia };
}

/** One fresh fake row with spies on every member the helper must not touch. */
function fakeRow() {
  const sample = fc.sample(
    arbScrollTarget.filter((c) => c.kind === 'full'),
    { numRuns: 1 },
  )[0];
  if (!sample?.spies) throw new Error('expected a full scroll target');
  return { row: sample.target as object, spies: sample.spies };
}

// Validates: Requirements 2.8, 3.13
describe('scrollOptionsFor', () => {
  it('uses auto behavior under reduced motion', () => {
    expect(scrollOptionsFor(true)).toEqual({ block: 'nearest', behavior: 'auto' });
  });

  it('uses smooth behavior when motion is allowed', () => {
    expect(scrollOptionsFor(false)).toEqual({ block: 'nearest', behavior: 'smooth' });
  });
});

// Validates: Requirements 3.13
describe('prefersReducedMotion', () => {
  it('returns matches for a host that reports reduced motion', () => {
    const { host, matchMedia } = fakeHost(true);
    expect(prefersReducedMotion(host)).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(QUERY);
  });

  it('returns matches for a host that allows motion', () => {
    const { host, matchMedia } = fakeHost(false);
    expect(prefersReducedMotion(host)).toBe(false);
    expect(matchMedia).toHaveBeenCalledWith(QUERY);
  });

  it('returns true when matchMedia is unavailable', () => {
    expect(prefersReducedMotion({})).toBe(true);
    expect(prefersReducedMotion(undefined)).toBe(true);
    expect(prefersReducedMotion(null)).toBe(true);
  });
});

// Validates: Requirements 2.8, 3.10, 3.12
describe('scrollIntoViewIfPresent', () => {
  it('returns false and does nothing for targets that cannot scroll', () => {
    const targets: unknown[] = [null, undefined, {}, { scrollIntoView: 5 }];
    for (const target of targets) {
      expect(scrollIntoViewIfPresent(target as never, true)).toBe(false);
      expect(scrollIntoViewIfPresent(target as never, false)).toBe(false);
    }
  });

  it('calls scrollIntoView once with the options and never focuses', () => {
    const scrollIntoView = vi.fn();
    const focus = vi.fn();
    const el = { scrollIntoView, focus };
    expect(scrollIntoViewIfPresent(el, true)).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
    expect(focus).not.toHaveBeenCalled();
  });

  it('passes smooth behavior when motion is allowed', () => {
    const scrollIntoView = vi.fn();
    expect(scrollIntoViewIfPresent({ scrollIntoView }, false)).toBe(true);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
  });
});

// Scroll seam: the store path both a map click and a list click use, then the
// same composition the RankedList effect runs.
// Validates: Requirements 1.8, 2.8, 3.12, 3.13
describe('scroll seam with the shell store', () => {
  beforeEach(() => {
    useShellStore.getState().select(null);
  });

  it.each([
    { reduced: true, behavior: 'auto' },
    { reduced: false, behavior: 'smooth' },
  ])('scrolls the selected row once (reduced motion: $reduced)', ({ reduced, behavior }) => {
    useShellStore.getState().select('240');
    const { selectedId } = useShellStore.getState();
    expect(selectedId).toBe('240');

    const { row, spies } = fakeRow();
    const rows = new Map<string, object>([[String(selectedId), row]]);
    const { host } = fakeHost(reduced);

    const scrolled = scrollIntoViewIfPresent(
      rows.get(selectedId as string) as never,
      prefersReducedMotion(host),
    );

    expect(scrolled).toBe(true);
    expect(spies.scrollIntoView.calls).toHaveLength(1);
    expect(spies.scrollIntoView.calls[0]).toEqual([{ block: 'nearest', behavior }]);
    expect(spies.focus.calls).toHaveLength(0);
    expect(spies.click.calls).toHaveLength(0);
    expect(spies.blur.calls).toHaveLength(0);
    // The scroll never changes the selection.
    expect(useShellStore.getState().selectedId).toBe('240');
  });

  it('does nothing when no row carries the selection', () => {
    useShellStore.getState().select('9999');
    const { selectedId } = useShellStore.getState();
    const rows = new Map<string, object>();
    const { host } = fakeHost(false);
    expect(
      scrollIntoViewIfPresent(rows.get(selectedId as string) as never, prefersReducedMotion(host)),
    ).toBe(false);
  });
});
