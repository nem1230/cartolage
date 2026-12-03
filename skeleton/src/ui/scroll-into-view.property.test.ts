import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arbScrollTarget } from '../testing/scroll-target';
import {
  prefersReducedMotion,
  scrollIntoViewIfPresent,
  type MediaHostLike,
} from './scroll-into-view';

const QUERY = '(prefers-reduced-motion: reduce)';

// Property 8: Scroll Selected Item Into View - Options and Safety
// **Validates: Requirements 2.8, 3.10, 3.12, 3.13**
describe('Property 8: scrollIntoViewIfPresent options and safety', () => {
  it('never throws, scrolls at most once with the right options, and touches no other member', () => {
    fc.assert(
      fc.property(fc.boolean(), arbScrollTarget, (reducedMotion, { kind, target, spies }) => {
        let result: boolean | undefined;
        expect(() => {
          result = scrollIntoViewIfPresent(target as never, reducedMotion);
        }).not.toThrow();

        const hasScroll = kind === 'full';
        expect(result).toBe(hasScroll);

        if (spies === undefined) {
          expect(hasScroll).toBe(false);
          return;
        }

        const { scrollIntoView, focus, click, blur } = spies;
        expect(scrollIntoView.calls.length).toBeLessThanOrEqual(1);
        expect(scrollIntoView.calls).toHaveLength(1);
        const [options] = scrollIntoView.calls[0] as [{ block: string; behavior: string }];
        expect(options.block).toBe('nearest');
        expect(options.behavior).toBe(reducedMotion ? 'auto' : 'smooth');
        expect(focus.calls).toHaveLength(0);
        expect(click.calls).toHaveLength(0);
        expect(blur.calls).toHaveLength(0);
      }),
    );
  });

  it('does nothing and returns false for every target without a scrollIntoView function', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        arbScrollTarget.filter((c) => c.kind !== 'full'),
        (reducedMotion, { target }) => {
          expect(scrollIntoViewIfPresent(target as never, reducedMotion)).toBe(false);
        },
      ),
    );
  });
});

// **Validates: Requirements 3.13**
describe('Property 8: prefersReducedMotion', () => {
  it('returns the media query matches value when matchMedia exists', () => {
    fc.assert(
      fc.property(fc.boolean(), (matches) => {
        const queries: string[] = [];
        const host: MediaHostLike = {
          matchMedia: (query: string) => {
            queries.push(query);
            return { matches };
          },
        };
        expect(prefersReducedMotion(host)).toBe(matches);
        expect(queries).toEqual([QUERY]);
      }),
    );
  });

  it('returns true when matchMedia is unavailable', () => {
    const arbHost = fc.oneof(
      fc.constant<MediaHostLike | null | undefined>(undefined),
      fc.constant<MediaHostLike | null | undefined>(null),
      fc.constant<MediaHostLike | null | undefined>({}),
      fc
        .oneof(fc.constant(undefined), fc.constant(null), fc.integer(), fc.string(), fc.boolean())
        .map<MediaHostLike>((matchMedia) => ({ matchMedia })),
    );
    fc.assert(
      fc.property(arbHost, (host) => {
        expect(prefersReducedMotion(host)).toBe(true);
      }),
    );
  });
});
