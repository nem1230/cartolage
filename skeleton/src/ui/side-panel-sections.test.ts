/**
 * Side-panel sections from `config.layout` and `PanelSpec`, the Card default collapse, and
 * `ShellWeightControls`. No DOM: components are called as functions and their element trees read.
 * The shell store hook is replaced by one that reads the real store's current state, so the real
 * store actions still run; the layout-mode hook returns the mode each test picks.
 */
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig, PanelProps } from '../config/types';
import type { ScoredItem } from '../scoring/index';
import type { LayoutMode } from './layout-mode';
import type { ShellState } from './store';

const rt = vi.hoisted(() => ({ layout: 'cards' as 'cards' | 'sheet' }));

vi.mock('./store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./store')>();
  const real = actual.useShellStore;
  const hook = Object.assign(<T>(selector: (s: ShellState) => T): T => selector(real.getState()), real);
  return { ...actual, useShellStore: hook };
});

vi.mock('./layout-mode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./layout-mode')>();
  return { ...actual, useLayoutMode: (): LayoutMode => rt.layout };
});

const { SidePanel } = await import('./SidePanel');
const { PanelSection } = await import('./PanelSection');
const { Card, CardView } = await import('./Card');
const { ShellWeightControls } = await import('./ShellWeightControls');
const { WeightSliders } = await import('./WeightSliders');
const { useShellStore } = await import('./store');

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

interface Thing {
  id: string;
  size: number;
  flag: boolean;
}

const Alpha = (_props: PanelProps<Thing>): null => null;
const Beta = (_props: PanelProps<Thing>): null => null;
const Controls = (): null => null;

const scoring: AppConfig<Thing>['scoring'] = {
  id: 'sample-model',
  factors: [
    { id: 'size', label: 'Size', value: (t) => t.size, direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 2 },
    { id: 'other', label: 'Other', value: (t) => t.size, direction: 'lower-is-better', normalize: 'minmax', defaultWeight: 1 },
  ],
};

function makeConfig(over: Partial<AppConfig<Thing>> = {}): AppConfig<Thing> {
  return {
    id: 'sample',
    title: 'Sample App',
    initialArea: { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' },
    initialCenter: [10, 20],
    adapters: [],
    layers: [],
    scoring,
    getItemId: (t) => t.id,
    toItem: (f) => ({ id: String(f.properties?.id), size: 1, flag: false }),
    collection: { bucketLabels: ['First'] },
    demoBannerText: 'Demo data in use.',
    ...over,
  };
}

const item = (id: string, flag: boolean): ScoredItem<Thing> => ({
  id,
  item: { id, size: 1, flag },
  score: 50,
  rank: 1,
  contributions: [],
});

function sectionsOf(config: AppConfig<Thing>, layout: LayoutMode, items: ScoredItem<Thing>[] = []) {
  rt.layout = layout;
  const tree = SidePanel({
    config,
    items,
    dataMode: 'demo',
    area: config.initialArea,
    setArea: () => {},
  });
  return findAll(tree, (el) => el.type === PanelSection).map((el) => el.props);
}

const ids = (sections: Props[]): unknown[] => sections.map((p) => p.id);

beforeEach(() => {
  useShellStore.setState({ weights: {}, lastValidWeights: {}, zeroWeights: false, cardCollapsed: {}, selectedId: null });
});

describe('SidePanel sections', () => {
  it.each(['cards', 'sheet'] as const)('keeps the default order and titles without layout (%s)', (layout) => {
    const sections = sectionsOf(makeConfig({ controls: Controls, panels: { first: Alpha, second: Beta } }), layout);
    expect(sections.map((p) => [p.id, p.title])).toEqual([
      ['controls', 'Area'],
      ['weights', 'Weights'],
      ['ranking', 'Ranking'],
      ['why', 'Why ranked'],
      ['app-first', 'first'],
      ['app-second', 'second'],
    ]);
    for (const p of sections) {
      expect(p.layout).toBe(layout);
      expect(p.defaultCollapsed).toBe(false);
    }
  });

  it('uses the same resolved order and titles in both layouts', () => {
    const config = makeConfig({
      controls: Controls,
      panels: { first: { component: Alpha, title: 'First one' }, second: Beta },
      layout: { order: ['controls', 'first', 'ranking'], hide: ['weights'], titles: { ranking: 'Results' }, collapsed: ['why'] },
    });
    const pick = (p: Props) => [p.id, p.title, p.defaultCollapsed];
    const cards = sectionsOf(config, 'cards').map(pick);
    expect(cards).toEqual([
      ['controls', 'Area', false],
      ['app-first', 'First one', false],
      ['ranking', 'Results', false],
      ['why', 'Why ranked', true],
      ['app-second', 'second', false],
    ]);
    expect(sectionsOf(config, 'sheet').map(pick)).toEqual(cards);
  });

  it('names an app panel region with its title', () => {
    rt.layout = 'cards';
    const tree = SidePanel({
      config: makeConfig({ panels: { first: { component: Alpha, title: 'First one' } } }),
      items: [],
      dataMode: 'demo',
      area: makeConfig().initialArea,
      setArea: () => {},
    });
    const region = findAll(tree, (el) => el.props.className === 'cl-app-panel')[0];
    expect(region?.props['aria-label']).toBe('First one');
  });

  it.each(['cards', 'sheet'] as const)('omits a panel whose visible() is false, with no empty section (%s)', (layout) => {
    const visible = vi.fn(({ items }: PanelProps<Thing>) => items.some((s) => s.item.flag));
    const config = makeConfig({ panels: { credits: { component: Alpha, title: 'Credits', visible }, other: Beta } });
    expect(ids(sectionsOf(config, layout, [item('a', false)]))).toEqual(['weights', 'ranking', 'why', 'app-other']);
    expect(visible).toHaveBeenLastCalledWith({ selected: null, items: [item('a', false)] });
    expect(ids(sectionsOf(config, layout, [item('a', false), item('b', true)]))).toEqual([
      'weights',
      'ranking',
      'why',
      'app-credits',
      'app-other',
    ]);
  });
});

describe('Card defaultCollapsed', () => {
  /** Renders the Card from the store, then its view, the way React would. */
  function view(defaultCollapsed?: boolean) {
    const el = Card({ id: 'why', title: 'Why ranked', defaultCollapsed, children: 'body' });
    const tree = CardView(el.props as Parameters<typeof CardView>[0]);
    const button = findAll(tree, (e) => e.type === 'button')[0]!;
    const body = findAll(tree, (e) => e.props.className === 'cl-card-body')[0]!;
    return { button, body, collapsed: (el.props as Props).collapsed };
  }

  it('starts collapsed, and each toggle flips the effective state with aria-expanded to match', () => {
    let v = view(true);
    expect(v.collapsed).toBe(true);
    expect(v.button.props['aria-expanded']).toBe(false);
    expect(v.body.props.hidden).toBe(true);

    (v.button.props.onClick as () => void)();
    expect(useShellStore.getState().cardCollapsed).toEqual({ why: false });
    v = view(true);
    expect(v.collapsed).toBe(false);
    expect(v.button.props['aria-expanded']).toBe(true);
    expect(v.body.props.hidden).toBe(false);

    (v.button.props.onClick as () => void)();
    v = view(true);
    expect(v.button.props['aria-expanded']).toBe(false);
    expect(useShellStore.getState().cardCollapsed).toEqual({ why: true });
  });

  it('starts expanded without defaultCollapsed, as before', () => {
    const v = view();
    expect(v.button.props['aria-expanded']).toBe(true);
    (v.button.props.onClick as () => void)();
    expect(useShellStore.getState().cardCollapsed).toEqual({ why: true });
  });

  it('lets an earlier user toggle win over the default', () => {
    useShellStore.setState({ cardCollapsed: { why: false } });
    expect(view(true).collapsed).toBe(false);
  });
});

describe('ShellWeightControls', () => {
  const sliders = (title?: string) => {
    const el = ShellWeightControls({ scoring, title });
    expect(el.type).toBe(WeightSliders);
    return el.props as Parameters<typeof WeightSliders>[0];
  };

  it('shows the store weights with the model defaults and factor labels', () => {
    useShellStore.getState().resetWeights({ size: 2, other: 1 });
    useShellStore.getState().setWeight('size', 5);
    const props = sliders('Preferences');
    expect(props.factors).toEqual([
      { id: 'size', label: 'Size' },
      { id: 'other', label: 'Other' },
    ]);
    expect(props.weights).toEqual({ size: 5, other: 1 });
    expect(props.defaults).toEqual({ size: 2, other: 1 });
    expect(props.zeroWeights).toBe(false);
    expect(props.label).toBe('Preferences');
  });

  it('writes slider changes and resets to the model defaults through the store', () => {
    sliders().onChange('other', 3);
    expect(useShellStore.getState().weights).toEqual({ other: 3 });
    expect(useShellStore.getState().lastValidWeights).toEqual({ other: 3 });
    sliders().onChange('other', 0);
    expect(sliders().zeroWeights).toBe(true);
    sliders().onReset();
    expect(useShellStore.getState().weights).toEqual({ size: 2, other: 1 });
    expect(useShellStore.getState().zeroWeights).toBe(false);
  });

  it('names the slider group "Weights" unless a title is given', () => {
    expect(sliders().label).toBeUndefined();
    const group = WeightSliders({ ...sliders(), label: undefined });
    expect((group.props as Props)['aria-label']).toBe('Weights');
    expect((WeightSliders({ ...sliders(), label: 'Preferences' }).props as Props)['aria-label']).toBe('Preferences');
  });
});
