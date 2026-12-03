import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  TOOLTIP_EDGE_MARGIN_PX,
  TOOLTIP_OFFSET_PX,
  clampTooltipPosition,
  createTooltipController,
  tooltipTextFor,
} from './tooltip-controller';

// Feature: ui-polish, Property 6: Tooltip text equals the callback result
// **Validates: Requirements 7.7, 7.8**
// Also covers 7.9 (at most one tooltip) and the viewport clamp behind 7.3.

const NUM_RUNS = 100;
const EPS = 1e-6;

/** Non-empty strings, including whitespace-only, padded, control characters, and astral unicode. */
const nonEmptyTextArb: fc.Arbitrary<string> = fc.oneof(
  fc.string({ unit: 'binary', minLength: 1, maxLength: 40 }),
  fc.string({ unit: 'grapheme', minLength: 1, maxLength: 40 }),
  fc.stringMatching(/^[ \t\n\r\u00a0\u2003\u200b]{1,8}$/),
  fc.tuple(fc.constantFrom(' ', '\n', '\u00a0'), fc.string({ minLength: 1, maxLength: 10 }), fc.constantFrom(' ', '\t', '\u2028')).map(
    ([a, b, c]) => `${a}${b}${c}`,
  ),
  fc.constantFrom('😀', 'e\u0301', '\u202eabc', '日本語', '\u0000', ' '),
);

interface Item {
  id: string;
  label: string;
}
const itemArb: fc.Arbitrary<Item> = fc.record({
  id: fc.string({ minLength: 1, maxLength: 8 }),
  label: fc.string({ unit: 'binary', maxLength: 20 }),
});

/** A callback result that must yield no tooltip: empty, non-string, or a throw. */
type Bad = 'empty' | 'number' | 'null' | 'undefined' | 'object' | 'throw';
const badArb: fc.Arbitrary<Bad> = fc.constantFrom('empty', 'number', 'null', 'undefined', 'object', 'throw');
function badCallback(kind: Bad): (item: Item) => string {
  return (() => {
    switch (kind) {
      case 'empty':
        return '';
      case 'number':
        return 5;
      case 'null':
        return null;
      case 'undefined':
        return undefined;
      case 'object':
        return { toString: () => 'x' };
      case 'throw':
        throw new Error('boom');
    }
  }) as unknown as (item: Item) => string;
}

const coordArb = fc.double({ min: -1e4, max: 1e4, noNaN: true, noDefaultInfinity: true });
const anchorArb = fc.record({ x: coordArb, y: coordArb });

describe('Feature: ui-polish, Property 6: Tooltip text equals the callback result', () => {
  it('tooltipTextFor returns a non-empty callback result exactly, and receives the item', () => {
    fc.assert(
      fc.property(itemArb, nonEmptyTextArb, (item, text) => {
        let received: Item | undefined;
        const result = tooltipTextFor((i: Item) => {
          received = i;
          return text;
        }, item);
        expect(result).toBe(text);
        expect(received).toBe(item);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('tooltipTextFor yields null for no callback, empty, non-string, or throwing callbacks', () => {
    fc.assert(
      fc.property(itemArb, badArb, (item, kind) => {
        expect(tooltipTextFor<Item>(undefined, item)).toBeNull();
        expect(tooltipTextFor(badCallback(kind), item)).toBeNull();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('the shown tooltip text equals getItemTooltip(item) for pointer and map-point anchors', () => {
    fc.assert(
      fc.property(itemArb, nonEmptyTextArb, anchorArb, fc.boolean(), (item, text, anchor, viaLngLat) => {
        const controller = createTooltipController({ project: ([lng, lat]) => ({ x: lng, y: lat }) });
        const resolved = tooltipTextFor(() => text, item);
        expect(resolved).not.toBeNull();
        if (viaLngLat) controller.showAtLngLat(resolved ?? '', [anchor.x, anchor.y], item.id);
        else controller.showAtPoint(resolved ?? '', anchor, item.id);
        const content = controller.getContent();
        expect(content?.text).toBe(text);
        expect(content?.itemId).toBe(item.id);
        expect(content?.anchor).toEqual(anchor);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('shows no tooltip for an item whose callback is missing, empty, non-string, or throws, and clears a prior one', () => {
    fc.assert(
      fc.property(itemArb, nonEmptyTextArb, anchorArb, badArb, fc.boolean(), (item, prior, anchor, kind, useMissing) => {
        const controller = createTooltipController();
        controller.showAtPoint(prior, anchor, 'prior');
        expect(controller.getContent()?.text).toBe(prior);
        const text = tooltipTextFor(useMissing ? undefined : badCallback(kind), item);
        expect(text).toBeNull();
        // The shell hides on a null result; an empty string also hides at the controller.
        controller.showAtPoint(text ?? '', anchor, item.id);
        expect(controller.getContent()).toBeNull();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('shows at most one tooltip at a time: after any show sequence the content is the latest shown item only', () => {
    const stepArb = fc.record({
      item: itemArb,
      text: fc.oneof(nonEmptyTextArb, fc.constant('')),
      anchor: anchorArb,
    });
    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1, maxLength: 12 }), (steps) => {
        const controller = createTooltipController();
        let notified = 0;
        controller.subscribe(() => {
          notified += 1;
        });
        for (const step of steps) {
          controller.showAtPoint(step.text, step.anchor, step.item.id);
          const content = controller.getContent();
          if (step.text === '') {
            expect(content).toBeNull();
          } else {
            // One content value, and it is this step's item and exact text.
            expect(content).not.toBeNull();
            expect(content?.text).toBe(step.text);
            expect(content?.itemId).toBe(step.item.id);
            expect(content?.anchor).toEqual(step.anchor);
          }
        }
        expect(notified).toBeLessThanOrEqual(steps.length);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('Feature: ui-polish, Property 6: clampTooltipPosition keeps the tooltip box in the viewport', () => {
  const extentArb = fc.double({ min: 1, max: 600, noNaN: true, noDefaultInfinity: true });
  const marginArb = fc.double({ min: 0, max: 20, noNaN: true, noDefaultInfinity: true });
  const offsetArb = fc.double({ min: 0, max: 40, noNaN: true, noDefaultInfinity: true });

  it('with the default offset and margin, a box that fits with its margin stays inside the margin box', () => {
    fc.assert(
      fc.property(
        anchorArb,
        fc.record({ width: extentArb, height: extentArb }),
        fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
        (anchor, size, extraW, extraH) => {
          const viewport = {
            width: size.width + 2 * TOOLTIP_EDGE_MARGIN_PX + extraW,
            height: size.height + 2 * TOOLTIP_EDGE_MARGIN_PX + extraH,
          };
          const { left, top } = clampTooltipPosition(anchor, size, viewport);
          expect(left).toBeGreaterThanOrEqual(TOOLTIP_EDGE_MARGIN_PX - EPS);
          expect(top).toBeGreaterThanOrEqual(TOOLTIP_EDGE_MARGIN_PX - EPS);
          expect(left + size.width).toBeLessThanOrEqual(viewport.width - TOOLTIP_EDGE_MARGIN_PX + EPS);
          expect(top + size.height).toBeLessThanOrEqual(viewport.height - TOOLTIP_EDGE_MARGIN_PX + EPS);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('for any offset and margin, a box that fits with its margin stays inside the margin box', () => {
    fc.assert(
      fc.property(
        anchorArb,
        fc.record({ width: extentArb, height: extentArb }),
        offsetArb,
        marginArb,
        fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
        (anchor, size, offsetPx, marginPx, extraW, extraH) => {
          const viewport = {
            width: size.width + 2 * marginPx + extraW,
            height: size.height + 2 * marginPx + extraH,
          };
          const { left, top } = clampTooltipPosition(anchor, size, viewport, offsetPx, marginPx);
          expect(left).toBeGreaterThanOrEqual(marginPx - EPS);
          expect(top).toBeGreaterThanOrEqual(marginPx - EPS);
          expect(left + size.width).toBeLessThanOrEqual(viewport.width - marginPx + EPS);
          expect(top + size.height).toBeLessThanOrEqual(viewport.height - marginPx + EPS);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('a box that fits the viewport (ignoring the margin) is never placed outside the viewport', () => {
    fc.assert(
      fc.property(
        anchorArb,
        fc.record({ width: extentArb, height: extentArb }),
        fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 400, noNaN: true, noDefaultInfinity: true }),
        (anchor, size, extraW, extraH) => {
          const viewport = { width: size.width + extraW, height: size.height + extraH };
          const { left, top } = clampTooltipPosition(anchor, size, viewport, TOOLTIP_OFFSET_PX, TOOLTIP_EDGE_MARGIN_PX);
          expect(left).toBeGreaterThanOrEqual(-EPS);
          expect(top).toBeGreaterThanOrEqual(-EPS);
          expect(left + size.width).toBeLessThanOrEqual(viewport.width + EPS);
          expect(top + size.height).toBeLessThanOrEqual(viewport.height + EPS);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
