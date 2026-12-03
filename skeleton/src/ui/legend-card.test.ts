import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Legend } from '../layers/types';
import { LAYER_CHIPS_LABEL, LEGEND_EMPTY_TEXT, LegendCard } from './LegendCard';
import {
  layerChipLabel,
  layerChipModels,
  legendOrnamentFor,
  legendSourceData,
  steppedBarSegments,
} from './legend-card-model';

// Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 13.5

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(join(UI_DIR, file), 'utf8');
const css = read('shell.css');

type Props = Record<string, unknown>;

function findAll(node: ReactNode, pred: (el: ReactElement<Props>) => boolean, out: ReactElement<Props>[] = []) {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child as ReactNode, pred, out);
  } else if (isValidElement<Props>(node)) {
    if (pred(node)) out.push(node);
    findAll(node.props.children as ReactNode, pred, out);
  }
  return out;
}

const byType = (type: string) => (el: ReactElement<Props>) => el.type === type;

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map((n) => textOf(n as ReactNode)).join('');
  if (isValidElement<Props>(node)) return textOf(node.props.children as ReactNode);
  return '';
}

const legend: Legend = {
  title: 'Sample score',
  classes: [
    { label: '0 to 10', color: '#111111', min: 0, max: 10 },
    { label: '10 to 20', color: '#222222', min: 10, max: 20 },
    { label: 'No data', color: '#999999', noData: true },
  ],
};

const layers = [
  { id: 'alpha', legend: { title: 'Alpha' } },
  { id: 'beta', legend: { title: 'Beta' } },
  { id: 'gamma', legend: { title: '' } },
];

describe('layer chip model', () => {
  it('has one chip per layer in order, labeled by title or id, with exactly one pressed', () => {
    const chips = layerChipModels(layers, 'beta');
    expect(chips.map((c) => c.id)).toEqual(['alpha', 'beta', 'gamma']);
    expect(chips.map((c) => c.label)).toEqual(['Alpha', 'Beta', 'gamma']);
    expect(chips.filter((c) => c.pressed).map((c) => c.id)).toEqual(['beta']);
  });

  it('falls back to the id for a blank or whitespace title', () => {
    expect(layerChipLabel({ id: 'x', legend: { title: '  ' } })).toBe('x');
  });
});

describe('stepped bar segments', () => {
  it('keeps order, labels, colors, and range, with the No data class last', () => {
    const segs = steppedBarSegments(legend);
    expect(segs.map((s) => [s.label, s.color, s.min, s.max, s.noData])).toEqual([
      ['0 to 10', '#111111', 0, 10, false],
      ['10 to 20', '#222222', 10, 20, false],
      ['No data', '#999999', undefined, undefined, true],
    ]);
    expect(segs.map((s) => s.index)).toEqual([0, 1, 2]);
  });

  it('moves a No data class that came first to the end', () => {
    const segs = steppedBarSegments({
      title: 'T',
      classes: [
        { label: 'No data', color: '#999999', noData: true },
        { label: 'a', color: '#111111', min: 0, max: 1 },
      ],
    });
    expect(segs.map((s) => s.label)).toEqual(['a', 'No data']);
  });

  it('returns no segments for a legend with no classes', () => {
    expect(steppedBarSegments({ title: 'T', classes: [] })).toEqual([]);
  });
});

describe('legendSourceData', () => {
  it('finds the data by adapter id, else an empty collection', () => {
    const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
    const results = [{ adapterId: 'a', data }] as unknown as Parameters<typeof legendSourceData>[0];
    expect(legendSourceData(results, 'a')).toBe(data);
    expect(legendSourceData(results, 'missing').features).toEqual([]);
  });
});

describe('LegendCard', () => {
  function card(l: Legend = legend, onSelect = vi.fn()) {
    const el = LegendCard({ chips: layerChipModels(layers, 'alpha'), legend: l, onSelect })!;
    return { el, onSelect };
  }

  it('shows the legend title and one segment per class, each with a visible label', () => {
    const { el } = card();
    expect(textOf(findAll(el, byType('h2'))[0])).toBe('Sample score');
    const items = findAll(el, byType('li'));
    expect(items.map((li) => textOf(li))).toEqual(['0 to 10', '10 to 20', 'No data']);
    const fills = findAll(el, byType('rect')).map((r) => r.props.fill);
    expect(fills).toEqual(['#111111', '#222222', '#999999']);
    // The swatch is decorative; the text label carries the meaning.
    for (const svg of findAll(el, byType('svg')).filter((s) => s.props.className === 'cl-legend-swatch')) {
      expect(svg.props['aria-hidden']).toBe('true');
    }
  });

  it('shows empty-state text instead of the bar, and keeps the chips', () => {
    const { el } = card({ title: 'Empty', classes: [] });
    expect(findAll(el, byType('ol'))).toHaveLength(0);
    expect(textOf(el)).toContain(LEGEND_EMPTY_TEXT);
    expect(findAll(el, byType('button'))).toHaveLength(3);
  });

  it('renders one button chip per layer with aria-pressed, exactly one true', () => {
    const { el } = card();
    const buttons = findAll(el, byType('button'));
    expect(buttons.map((b) => b.props['data-layer-id'])).toEqual(['alpha', 'beta', 'gamma']);
    expect(buttons.map((b) => b.props['aria-pressed'])).toEqual([true, false, false]);
    expect(buttons.every((b) => b.props.type === 'button')).toBe(true);
    expect(textOf(buttons[2])).toBe('gamma');
    const group = findAll(el, (e) => e.props.role === 'group')[0]!;
    expect(group.props['aria-label']).toBe(LAYER_CHIPS_LABEL);
    expect(LAYER_CHIPS_LABEL).toBe('Map layer');
  });

  it('marks the active chip with a check icon as well as color', () => {
    const { el } = card();
    const [active, other] = findAll(el, byType('button'));
    expect(findAll(active, (e) => e.props.className === 'cl-chip-check')).toHaveLength(1);
    expect(findAll(other, (e) => e.props.className === 'cl-chip-check')).toHaveLength(0);
  });

  it('selects a layer through the chip click (a native button also handles Enter and Space)', () => {
    const { el, onSelect } = card();
    const beta = findAll(el, byType('button'))[1]!;
    (beta.props.onClick as () => void)();
    expect(onSelect).toHaveBeenCalledWith('beta');
  });

  it('renders nothing when there are no layers', () => {
    expect(LegendCard({ chips: [], legend, onSelect: vi.fn() })).toBeNull();
  });

  it('has no inline style attribute', () => {
    const { el } = card();
    expect(findAll(el, (e) => e.props.style !== undefined)).toHaveLength(0);
    expect(read('LegendCard.tsx')).not.toMatch(/\bstyle=/);
  });
});

describe('legendOrnamentFor', () => {
  const asset = { svg: '<svg></svg>' };

  it('returns the resolved ornament by default and when the layer opts in', () => {
    expect(legendOrnamentFor(undefined, asset)).toBe(asset);
    expect(legendOrnamentFor({}, asset)).toBe(asset);
    expect(legendOrnamentFor({ legendOrnament: true }, asset)).toBe(asset);
  });

  it('returns undefined when the layer sets legendOrnament to false', () => {
    expect(legendOrnamentFor({ legendOrnament: false }, asset)).toBeUndefined();
  });
});

describe('AppShell wiring and CSS', () => {
  it('mounts the Legend_Card inside the map column, and SidePanel no longer renders the picker', () => {
    const shell = read('AppShell.tsx');
    expect(shell).toMatch(/<div className="cl-map-col">[\s\S]*<LegendCard[\s\S]*<\/div>\s*<SidePanel/);
    expect(read('SidePanel.tsx')).not.toContain('LayerPicker');
  });

  it('passes the legend ornament through legendOrnamentFor with the active layer def', () => {
    const shell = read('AppShell.tsx');
    expect(shell).toMatch(
      /ornament=\{legendOrnamentFor\(\s*config\.layers\.find\(\(d\) => d\.id === legendActiveId\),\s*resolveOrnaments\(theme, config\.ornaments\)\.legendSegment,?\s*\)\}/,
    );
  });

  /** Declarations of the first rule whose selector is exactly `selector`. */
  function rule(selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  }

  it('gives chips a target of at least 24 CSS px and a distinct pressed style', () => {
    expect(rule('.cl-chip')).toContain('min-height: 1.75rem');
    expect(rule('.cl-chip')).toContain('min-width: 1.5rem');
    expect(rule('.cl-chip-active')).toContain('var(--cl-color-accent)');
  });

  it('floats at the top right, away from the bottom-right attribution and the left card stack', () => {
    const legendRule = rule('.cl-legend-card');
    expect(legendRule).toContain('position: absolute');
    expect(legendRule).toContain('top: var(--cl-space-lg)');
    expect(legendRule).toContain('right: var(--cl-space-lg)');
    expect(legendRule).not.toMatch(/bottom:/);
    expect(rule('.cl-shell-cards .cl-legend-card')).toContain('27rem');
  });

  it('uses tokens only for color in the legend and chip rules', () => {
    for (const sel of ['.cl-legend-card', '.cl-legend-swatch', '.cl-legend-label', '.cl-chip', '.cl-chip-active']) {
      expect(rule(sel)).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
    }
  });
});
