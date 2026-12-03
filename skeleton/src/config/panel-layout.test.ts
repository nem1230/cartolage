import { memo } from 'react';
import { describe, expect, it } from 'vitest';
import {
  BUILTIN_SECTION_IDS,
  BUILTIN_SECTION_TITLES,
  ConfigError,
  resolvePanels,
  resolveSections,
  validateConfig,
  type AppConfig,
  type PanelProps,
} from './index';

interface Thing {
  id: string;
  size: number;
}

const Alpha = (_props: PanelProps<Thing>): null => null;
const Beta = (_props: PanelProps<Thing>): null => null;
const Gamma = (_props: PanelProps<Thing>): null => null;
const Controls = (): null => null;

function makeConfig(over: Partial<AppConfig<Thing>> = {}): AppConfig<Thing> {
  return {
    id: 'sample',
    title: 'Sample App',
    initialArea: { kind: 'radius', center: [10, 20], radius: 5, unit: 'km' },
    initialCenter: [10, 20],
    adapters: [
      { id: 'things', label: 'Things', attribution: 'Invented data', fixture: async () => ({ type: 'FeatureCollection', features: [] }) },
    ],
    layers: [{ id: 'size-layer', source: 'things', type: 'points', legend: { title: 'Size' } }],
    scoring: {
      id: 'sample-model',
      factors: [
        { id: 'size', label: 'Size', value: (t) => t.size, direction: 'higher-is-better', normalize: 'minmax', defaultWeight: 1 },
      ],
    },
    getItemId: (t) => t.id,
    toItem: (f) => ({ id: String(f.properties?.id), size: Number(f.properties?.size) }),
    collection: { bucketLabels: ['First', 'Second'] },
    demoBannerText: 'Demo data in use.',
    ...over,
  };
}

function issuesOf(config: AppConfig<Thing>): string[] {
  try {
    validateConfig(config);
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as ConfigError).issues;
  }
  return [];
}

const summary = (config: AppConfig<Thing>) =>
  resolveSections(config).map((s) => ({ kind: s.kind, id: s.id, cardId: s.cardId, title: s.title }));

/** First word capitalized, every later letter lower case. */
const isSentenceCase = (title: string): boolean => /^[A-Z][^A-Z]*$/.test(title);

describe('resolveSections without layout (unchanged default)', () => {
  it('matches the fixed order and titles the side panel used before layout existed', () => {
    const config = makeConfig({ controls: Controls, panels: { 'Second panel': Beta, first: Alpha } });
    // The old SidePanel: Area (controls), Weights, Ranking, Why ranked, then panels in key order,
    // each titled with its key and keyed `app-<key>`.
    expect(summary(config)).toEqual([
      { kind: 'builtin', id: 'controls', cardId: 'controls', title: 'Area' },
      { kind: 'builtin', id: 'weights', cardId: 'weights', title: 'Weights' },
      { kind: 'builtin', id: 'ranking', cardId: 'ranking', title: 'Ranking' },
      { kind: 'builtin', id: 'why', cardId: 'why', title: 'Why ranked' },
      { kind: 'panel', id: 'Second panel', cardId: 'app-Second panel', title: 'Second panel' },
      { kind: 'panel', id: 'first', cardId: 'app-first', title: 'first' },
    ]);
    for (const s of resolveSections(config)) {
      expect(s.defaultCollapsed).toBe(false);
    }
  });

  it('omits controls when the config has none', () => {
    expect(summary(makeConfig()).map((s) => s.id)).toEqual(['weights', 'ranking', 'why']);
  });

  it('treats an empty order like no order', () => {
    const panels = { a: Alpha, b: Beta };
    expect(summary(makeConfig({ panels, layout: { order: [] } }))).toEqual(summary(makeConfig({ panels })));
  });
});

describe('resolvePanels', () => {
  it('titles a plain component with its key and fills spec defaults', () => {
    const visible = (): boolean => true;
    const resolved = resolvePanels(
      makeConfig({
        panels: {
          plain: Alpha,
          spec: { component: Beta, title: 'Nice title', defaultCollapsed: true, visible },
          bare: { component: Gamma },
        },
      }),
    );
    expect(resolved).toEqual([
      { id: 'plain', title: 'plain', component: Alpha, defaultCollapsed: false, visible: undefined },
      { id: 'spec', title: 'Nice title', component: Beta, defaultCollapsed: true, visible },
      { id: 'bare', title: 'bare', component: Gamma, defaultCollapsed: false, visible: undefined },
    ]);
  });

  it('treats a memo component as a component, not a spec', () => {
    const Memo = memo(Alpha);
    const config = makeConfig({ panels: { m: Memo } });
    expect(resolvePanels(config)[0]?.component).toBe(Memo);
    expect(issuesOf(config)).toEqual([]);
  });
});

describe('resolveSections with layout', () => {
  const panels = { a: Alpha, b: Beta, c: Gamma };

  it('puts listed ids first, in order, and the rest in the default order after them', () => {
    const config = makeConfig({ controls: Controls, panels, layout: { order: ['b', 'why', 'weights'] } });
    expect(summary(config).map((s) => s.id)).toEqual(['b', 'why', 'weights', 'controls', 'ranking', 'a', 'c']);
  });

  it('hides built-ins, also when they are listed in order', () => {
    const config = makeConfig({ panels, layout: { order: ['weights', 'a'], hide: ['weights', 'why'] } });
    expect(summary(config).map((s) => s.id)).toEqual(['a', 'ranking', 'b', 'c']);
  });

  it('renames built-ins and keeps their card ids', () => {
    const config = makeConfig({ layout: { titles: { ranking: 'Places', why: 'Why this one' } } });
    expect(summary(config)).toEqual([
      { kind: 'builtin', id: 'weights', cardId: 'weights', title: 'Weights' },
      { kind: 'builtin', id: 'ranking', cardId: 'ranking', title: 'Places' },
      { kind: 'builtin', id: 'why', cardId: 'why', title: 'Why this one' },
    ]);
  });

  it('marks built-ins collapsed from layout, and panels from their spec', () => {
    const config = makeConfig({
      panels: { a: { component: Alpha, defaultCollapsed: true }, b: Beta },
      layout: { collapsed: ['why'] },
    });
    const byId = new Map(resolveSections(config).map((s) => [s.id, s]));
    expect(byId.get('why')?.defaultCollapsed).toBe(true);
    expect(byId.get('ranking')?.defaultCollapsed).toBe(false);
    expect(byId.get('a')).toMatchObject({ defaultCollapsed: true });
    expect(byId.get('b')).toMatchObject({ defaultCollapsed: false });
  });

  it('passes validation for a full valid layout', () => {
    const config = makeConfig({
      controls: Controls,
      panels: { a: { component: Alpha, visible: () => true }, b: Beta },
      layout: {
        order: ['controls', 'a', 'ranking'],
        hide: ['weights'],
        titles: { ranking: 'Places' },
        collapsed: ['why'],
      },
    });
    expect(issuesOf(config)).toEqual([]);
  });
});

describe('layout and panels validation', () => {
  it('names the field and id of unknown and duplicate ids', () => {
    const config = makeConfig({
      panels: { a: Alpha },
      layout: {
        order: ['a', 'nope', 'a'],
        hide: ['legend' as never],
        titles: { extra: 'X' } as never,
        collapsed: ['b' as never],
      },
    });
    expect(issuesOf(config)).toEqual([
      'Unknown section id in layout.order: "nope"',
      'Duplicate section id in layout.order: "a"',
      'Unknown built-in section id in layout.hide: "legend"',
      'Unknown built-in section id in layout.collapsed: "b"',
      'Unknown built-in section id in layout.titles: "extra"',
    ]);
    expect(() => validateConfig(config)).toThrow(ConfigError);
  });

  it('rejects a spec without a component function and a non-function visible', () => {
    const issues = issuesOf(
      makeConfig({
        panels: {
          noComponent: { title: 'No component' } as never,
          badComponent: { component: 'Alpha' } as never,
          badVisible: { component: Alpha, visible: true } as never,
        },
      }),
    );
    expect(issues).toEqual([
      'Invalid panel "noComponent": component must be a component function',
      'Invalid panel "badComponent": component must be a component function',
      'Invalid panel "badVisible": visible must be a function',
    ]);
  });

  it('rejects an empty title, a non-boolean defaultCollapsed, and an empty built-in title', () => {
    const issues = issuesOf(
      makeConfig({
        panels: { a: { component: Alpha, title: ' ', defaultCollapsed: 'yes' } as never },
        layout: { titles: { why: '' } },
      }),
    );
    expect(issues).toEqual([
      'Invalid panel "a": title must be a non-empty string',
      'Invalid panel "a": defaultCollapsed must be a boolean',
      'Invalid layout.titles.why: expected a non-empty string',
    ]);
  });

  it('rejects a panel key that is also a built-in id when layout.order is used', () => {
    expect(issuesOf(makeConfig({ panels: { weights: Alpha } }))).toEqual([]);
    expect(issuesOf(makeConfig({ panels: { weights: Alpha }, layout: { order: ['why'] } }))).toEqual([
      'Panel key "weights" is also a built-in section id, so layout.order cannot name it',
    ]);
  });

  it('rejects non-array id lists and a non-object layout', () => {
    expect(issuesOf(makeConfig({ layout: { order: 'why' } as never }))).toEqual([
      'Invalid layout.order: expected an array of section ids',
    ]);
    expect(issuesOf(makeConfig({ layout: 3 as never }))).toEqual(['Invalid layout: expected an object']);
  });
});

describe('section titles', () => {
  it('gives every built-in section a sentence-case default title', () => {
    expect(BUILTIN_SECTION_IDS).toEqual(['controls', 'weights', 'ranking', 'why']);
    for (const id of BUILTIN_SECTION_IDS) {
      expect({ id, sentenceCase: isSentenceCase(BUILTIN_SECTION_TITLES[id]) }).toEqual({ id, sentenceCase: true });
    }
    expect(BUILTIN_SECTION_TITLES).toEqual({ controls: 'Area', weights: 'Weights', ranking: 'Ranking', why: 'Why ranked' });
  });
});
