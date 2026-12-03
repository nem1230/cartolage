import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { mergeTokens, lightTokens } from '../ui/tokens';
import {
  layerDefSetArb,
  orderedGroupPlanArb,
  partialTokenOverrideArb,
  pointCollection,
  pointSetArb,
  selectionSequenceArb,
  styleLayersWithoutSymbolsArb,
  styleLayersWithSymbolsArb,
} from './ui-polish';

// Feature: ui-polish. **Validates: Requirements 2.9, 5.6, 8.8, 11.7**

describe('ui-polish generators', () => {
  it('layer-definition sets have 1 to 10 unique ids', () => {
    fc.assert(
      fc.property(layerDefSetArb(), (defs) => {
        expect(defs.length).toBeGreaterThanOrEqual(1);
        expect(defs.length).toBeLessThanOrEqual(10);
        expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length);
      }),
    );
  });

  it('point sets have unique ids and in-range [lng, lat]', () => {
    fc.assert(
      fc.property(pointSetArb(), (points) => {
        expect(new Set(points.map((p) => p.id)).size).toBe(points.length);
        for (const p of points) {
          expect(Math.abs(p.coordinates[0])).toBeLessThanOrEqual(180);
          expect(Math.abs(p.coordinates[1])).toBeLessThanOrEqual(90);
        }
        expect(pointCollection(points).features).toHaveLength(points.length);
      }),
    );
  });

  it('ordered-group plans have 1 to 3 groups and unique item ids', () => {
    fc.assert(
      fc.property(orderedGroupPlanArb, (plan) => {
        expect(plan.groups.length).toBeGreaterThanOrEqual(1);
        expect(plan.groups.length).toBeLessThanOrEqual(3);
        const ids = plan.groups.flatMap((g) => g.items.map((i) => i.id));
        expect(ids.length).toBeGreaterThan(0);
        expect(new Set(ids).size).toBe(ids.length);
      }),
    );
  });

  it('style layer lists respect the symbol flag', () => {
    fc.assert(
      fc.property(styleLayersWithSymbolsArb, (layers) => {
        expect(layers.some((l) => l.type === 'symbol')).toBe(true);
      }),
    );
    fc.assert(
      fc.property(styleLayersWithoutSymbolsArb, (layers) => {
        expect(layers.some((l) => l.type === 'symbol')).toBe(false);
      }),
    );
  });

  it('token overrides merge without throwing and without mutating the base', () => {
    const before = JSON.stringify(lightTokens);
    fc.assert(
      fc.property(partialTokenOverrideArb, (override) => {
        mergeTokens(lightTokens, override);
        expect(JSON.stringify(lightTokens)).toBe(before);
      }),
    );
  });

  it('selection sequences only use the given ids or null', () => {
    fc.assert(
      fc.property(selectionSequenceArb(['a', 'b']), (steps) => {
        for (const s of steps) expect([null, 'a', 'b']).toContain(s.id);
      }),
    );
  });
});
