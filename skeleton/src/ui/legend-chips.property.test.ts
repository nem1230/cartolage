import fc from 'fast-check';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createLayerRegistry } from '../layers/registry';
import type { Legend } from '../layers/types';
import { layerDefSetArb } from '../testing/ui-polish';
import { LegendCard } from './LegendCard';
import { layerChipModels } from './legend-card-model';
import { lightTokens } from './tokens';

// Feature: ui-polish, Property 9: Layer_Chip ids equal registered layer ids in order
// **Validates: Requirements 9.7, 9.8**

const NUM_RUNS = 150;

type Props = Record<string, unknown>;

function findButtons(node: ReactNode, out: ReactElement<Props>[] = []): ReactElement<Props>[] {
  if (Array.isArray(node)) {
    for (const child of node) findButtons(child as ReactNode, out);
  } else if (isValidElement<Props>(node)) {
    if (node.type === 'button') out.push(node);
    findButtons(node.props.children as ReactNode, out);
  }
  return out;
}

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map((n) => textOf(n as ReactNode)).join('');
  if (isValidElement<Props>(node)) return textOf(node.props.children as ReactNode);
  return '';
}

/** Titles that exercise the label fallback: empty, whitespace only, and ordinary text. */
const titleArb = fc.oneof(
  fc.constant(''),
  fc.stringMatching(/^[ \t]{1,3}$/),
  fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,15}$/),
);

/** Registered defs (unique ids from the shared generator) with titles replaced by varied ones. */
const defsArb = layerDefSetArb().chain((defs) =>
  fc
    .array(titleArb, { minLength: defs.length, maxLength: defs.length })
    .map((titles) => defs.map((d, i) => ({ ...d, legend: { ...d.legend, title: titles[i]! } }))),
);

/** Active id: null, one of the registered ids (by index), or a string that is not registered. */
const scenarioArb = defsArb.chain((defs) =>
  fc.record({
    defs: fc.constant(defs),
    activeId: fc.oneof(
      fc.constant<string | null>(null),
      fc.nat({ max: defs.length - 1 }).map((i): string | null => defs[i]!.id),
      fc.string({ maxLength: 12 }).filter((s) => !defs.some((d) => d.id === s)),
    ),
  }),
);

const legend: Legend = { title: 'Sample', classes: [] };

describe('Property 9: Layer_Chip ids equal registered layer ids in order', () => {
  it('chip models mirror the registry: ids and order, labels, and at most one pressed chip', () => {
    fc.assert(
      fc.property(scenarioArb, ({ defs, activeId }) => {
        const registry = createLayerRegistry(lightTokens);
        for (const def of defs) registry.register(def);
        const registered = registry.list();
        const chips = layerChipModels(registered, activeId);

        expect(chips.map((c) => c.id)).toEqual(registered.map((l) => l.id));
        expect(chips.map((c) => c.id)).toEqual(defs.map((d) => d.id));
        expect(new Set(chips.map((c) => c.id)).size).toBe(chips.length);

        chips.forEach((chip, i) => {
          const title = registered[i]!.legend.title;
          expect(chip.label).toBe(title.trim() === '' ? chip.id : title);
        });

        const named = activeId !== null && registered.some((l) => l.id === activeId);
        const pressed = chips.filter((c) => c.pressed).map((c) => c.id);
        expect(pressed).toEqual(named ? [activeId] : []);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rendered LegendCard buttons carry the chip ids in order, with matching aria-pressed and labels', () => {
    fc.assert(
      fc.property(scenarioArb, ({ defs, activeId }) => {
        const chips = layerChipModels(defs, activeId);
        const card = LegendCard({ chips, legend, onSelect: vi.fn() });
        const buttons = findButtons(card);

        expect(buttons.map((b) => b.props['data-layer-id'])).toEqual(defs.map((d) => d.id));
        expect(buttons.map((b) => b.props['aria-pressed'])).toEqual(chips.map((c) => c.pressed));
        expect(buttons.map((b) => textOf(b))).toEqual(chips.map((c) => c.label));
        expect(new Set(buttons.map((b) => b.props['data-layer-id'])).size).toBe(buttons.length);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
