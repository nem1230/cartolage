import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PIN_ANIMATION_MS,
  PIN_DROP_MAX_TOTAL_MS,
  PIN_DROP_STAGGER_MS,
  SETTLED_PIN,
  planPinReveal,
} from './pin-drop';
import type { PinTiming } from './pin-drop';

const NONE: ReadonlyMap<string, PinTiming> = new Map();

/** Distinct pin ids, in itinerary order. */
const keysArb = (maxLength: number) => fc.uniqueArray(fc.integer({ min: 0, max: 500 }), { maxLength }).map((ns) => ns.map((n) => `p${n}`));

describe('Pin_Drop reveal planner', () => {
  /**
   * **Validates: Requirements 20.1, 26.10**
   */
  it('delays new pins 0, 80, 160, ... in order for plans up to 3 days (18 stops)', () => {
    fc.assert(
      fc.property(keysArb(18), fc.nat(1_000_000), (keys, nowMs) => {
        const { reveals } = planPinReveal({ keys, previous: NONE, nowMs, reducedMotion: false });
        expect([...reveals.keys()]).toEqual(keys);
        keys.forEach((key, i) => {
          expect(reveals.get(key)).toEqual({ isNew: true, revealDelayMs: i * PIN_DROP_STAGGER_MS });
        });
      }),
      { numRuns: 200 },
    );
  });

  /**
   * **Validates: Requirements 26.10**
   */
  it('keeps delays non-decreasing and the whole sequence within 2,000 ms for any batch size', () => {
    fc.assert(
      fc.property(keysArb(200), (keys) => {
        const { reveals } = planPinReveal({ keys, previous: NONE, nowMs: 0, reducedMotion: false });
        const delays = keys.map((k) => (reveals.get(k) as { revealDelayMs: number }).revealDelayMs);
        for (let i = 1; i < delays.length; i += 1) {
          expect(delays[i] as number).toBeGreaterThanOrEqual(delays[i - 1] as number);
        }
        if (delays.length > 0) {
          expect(Math.max(...delays) + PIN_ANIMATION_MS).toBeLessThanOrEqual(PIN_DROP_MAX_TOTAL_MS);
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * **Validates: Requirements 20.3, 26.11**
   */
  it('reveals every pin at once with delay 0 and no animation flag under Reduced_Motion', () => {
    fc.assert(
      fc.property(keysArb(60), keysArb(60), fc.nat(1_000_000), (before, keys, nowMs) => {
        const first = planPinReveal({ keys: before, previous: NONE, nowMs, reducedMotion: true });
        const next = planPinReveal({ keys, previous: first.timings, nowMs, reducedMotion: true });
        for (const reveal of [...first.reveals.values(), ...next.reveals.values()]) {
          expect(reveal).toEqual(SETTLED_PIN);
        }
      }),
      { numRuns: 200 },
    );
  });

  /**
   * **Validates: Requirements 20.1, 20.5**
   */
  it('never animates pins that were shown before the sequence ended, and staggers only the newest', () => {
    fc.assert(
      fc.property(keysArb(18), keysArb(18), (before, keys) => {
        const first = planPinReveal({ keys: before, previous: NONE, nowMs: 0, reducedMotion: false });
        // Well after the first sequence ended.
        const next = planPinReveal({ keys, previous: first.timings, nowMs: PIN_DROP_MAX_TOTAL_MS * 2, reducedMotion: false });
        const known = new Set(before);
        const added = keys.filter((k) => !known.has(k));
        for (const key of keys) {
          if (known.has(key)) expect(next.reveals.get(key)).toEqual(SETTLED_PIN);
        }
        added.forEach((key, i) => {
          expect(next.reveals.get(key)).toEqual({ isNew: true, revealDelayMs: i * PIN_DROP_STAGGER_MS });
        });
      }),
      { numRuns: 200 },
    );
  });

  /**
   * **Validates: Requirements 26.12**
   */
  it('is idempotent: rebuilding with the same pins at the same time gives the same answer', () => {
    fc.assert(
      fc.property(keysArb(30), fc.boolean(), fc.nat(5_000), (keys, reducedMotion, nowMs) => {
        const first = planPinReveal({ keys, previous: NONE, nowMs, reducedMotion });
        const again = planPinReveal({ keys, previous: first.timings, nowMs, reducedMotion });
        expect(again.reveals).toEqual(first.reveals);
        expect(again.timings).toEqual(first.timings);
      }),
      { numRuns: 200 },
    );
  });
});
