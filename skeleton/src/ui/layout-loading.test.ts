import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { BottomSheetView } from './BottomSheet';
import { CardView } from './Card';
import { layoutModeFor } from './layout-mode';
import { loadStatusKind, visibleResults } from './load-state';
import type { ShellLoadState } from './load-state';
import { LoadStatus } from './LoadStatus';
import { SkeletonLoader } from './SkeletonLoader';
import { useShellStore } from './store';

// Validates: Requirements 6.3, 6.4, 6.6, 6.7, 10.1, 10.2, 10.3, 10.5, 10.6
// Fills gaps left by card-sheet.test.ts, layout.test.ts, load-status.test.ts, and store.test.ts:
// multi-step interaction sequences driven by the real store, state preservation across a layout
// crossing, and the full load lifecycle.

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

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(join(UI_DIR, file), 'utf8');

function resetStore(): void {
  useShellStore.setState({
    cardCollapsed: {},
    sheetHeight: 'peek',
    weights: {},
    lastValidWeights: {},
    zeroWeights: false,
    selectedId: null,
  });
}

/** Render a card from the current store state, the way `Card` does. */
function cardFromStore(id: string, children: ReactNode = 'body') {
  const collapsed = useShellStore.getState().cardCollapsed[id] === true;
  const el = CardView({
    id,
    title: 'Why ranked',
    collapsed,
    onToggle: () => useShellStore.getState().toggleCard(id),
    children,
  });
  return {
    el,
    button: findAll(el, byType('button'))[0]!,
    body: findAll(el, (e) => e.props.className === 'cl-card-body')[0]!,
    header: findAll(el, byType('header'))[0]!,
  };
}

describe('Card collapse driven by the store (6.3, 6.4)', () => {
  beforeEach(resetStore);

  it('flips aria-expanded on each activation and keeps the same button and header', () => {
    const states: boolean[] = [];
    const first = cardFromStore('why');
    states.push(first.button.props['aria-expanded'] as boolean);
    (first.button.props.onClick as () => void)();
    const second = cardFromStore('why');
    states.push(second.button.props['aria-expanded'] as boolean);
    (second.button.props.onClick as () => void)();
    const third = cardFromStore('why');
    states.push(third.button.props['aria-expanded'] as boolean);
    expect(states).toEqual([true, false, true]);

    // Same element types in the header before and after, so React keeps the button (and focus).
    const types = (header: ReactElement<Props>) =>
      (header.props.children as ReactElement[]).map((c) => c.type);
    expect(types(second.header)).toEqual(types(first.header));
    expect(types(third.header)).toEqual(types(first.header));
    expect(second.button.props.type).toBe('button');
    expect(second.button.props['aria-controls']).toBe(first.button.props['aria-controls']);
  });

  it('hides the body when collapsed but keeps its content mounted, then restores it', () => {
    (cardFromStore('why').button.props.onClick as () => void)();
    const collapsed = cardFromStore('why', 'kept content');
    expect(collapsed.body.props.hidden).toBe(true);
    expect(collapsed.body.props.children).toBe('kept content');
    (collapsed.button.props.onClick as () => void)();
    const expanded = cardFromStore('why', 'kept content');
    expect(expanded.body.props.hidden).toBe(false);
    expect(expanded.body.props.children).toBe('kept content');
  });

  it('starts expanded and stays collapsed through a re-rank and a new selection', () => {
    expect(cardFromStore('why').button.props['aria-expanded']).toBe(true);
    useShellStore.getState().toggleCard('why');
    useShellStore.getState().resetWeights({ a: 2, b: 1 });
    useShellStore.getState().setWeight('a', 5);
    useShellStore.getState().select('t-42');
    const after = cardFromStore('why', 'new content after re-rank');
    expect(after.button.props['aria-expanded']).toBe(false);
    expect(after.body.props.hidden).toBe(true);
  });

  it('collapses one card without touching another', () => {
    useShellStore.getState().toggleCard('weights');
    expect(cardFromStore('weights').button.props['aria-expanded']).toBe(false);
    expect(cardFromStore('ranking').button.props['aria-expanded']).toBe(true);
  });
});

describe('BottomSheet cycle driven by the store (6.6)', () => {
  beforeEach(resetStore);

  function sheetFromStore() {
    const el = BottomSheetView({
      height: useShellStore.getState().sheetHeight,
      onCycle: () => useShellStore.getState().cycleSheet(),
      children: 'content',
    });
    return {
      el,
      handle: findAll(el, byType('button'))[0]!,
      live: findAll(el, (e) => e.props.role === 'status')[0]!,
    };
  }

  it('opens at peek and announces peek → half → full → peek through the handle', () => {
    const announced: string[] = [];
    const names: string[] = [];
    let sheet = sheetFromStore();
    announced.push(sheet.live.props.children as string);
    names.push(sheet.handle.props['aria-label'] as string);
    for (let i = 0; i < 3; i += 1) {
      (sheet.handle.props.onClick as () => void)();
      sheet = sheetFromStore();
      announced.push(sheet.live.props.children as string);
      names.push(sheet.handle.props['aria-label'] as string);
    }
    expect(announced).toEqual([
      'Panel height: peek',
      'Panel height: half',
      'Panel height: full',
      'Panel height: peek',
    ]);
    expect(names.map((n) => /: (\w+)\./.exec(n)?.[1])).toEqual(['peek', 'half', 'full', 'peek']);
  });

  it('keeps the same handle button and a polite live region at every height', () => {
    for (let i = 0; i < 4; i += 1) {
      const { el, handle, live } = sheetFromStore();
      expect(handle.props.type).toBe('button');
      expect(live.props['aria-live']).toBe('polite');
      expect(String((el.props as Props).className)).toContain(`cl-sheet-${useShellStore.getState().sheetHeight}`);
      (handle.props.onClick as () => void)();
    }
  });
});

describe('crossing 768 CSS px keeps state (6.7)', () => {
  beforeEach(resetStore);

  it('maps width changes to a mode without touching weights, selection, or card state', () => {
    const store = useShellStore.getState();
    store.resetWeights({ need: 3, canopyGap: 2 });
    store.setWeight('need', 4);
    store.select('feature-7');
    store.toggleCard('weights');
    const before = {
      weights: useShellStore.getState().weights,
      lastValidWeights: useShellStore.getState().lastValidWeights,
      selectedId: useShellStore.getState().selectedId,
      cardCollapsed: useShellStore.getState().cardCollapsed,
    };

    // wide → narrow → wide, as a matchMedia change event would deliver
    const modes = [false, true, false, true].map((narrow) => layoutModeFor(narrow));
    expect(modes).toEqual(['cards', 'sheet', 'cards', 'sheet']);

    expect(useShellStore.getState()).toMatchObject(before);
  });

  it('keeps the mode out of the store and does not remount the shell per mode', () => {
    expect(useShellStore.getState()).not.toHaveProperty('layout');
    expect(read('layout-mode.ts')).not.toMatch(/from '\.\/store'/);
    // Only a class name depends on the mode in AppShell; no `key` that would remount the tree.
    expect(read('AppShell.tsx')).not.toMatch(/key=\{layout\}/);
    expect(read('SidePanel.tsx')).not.toMatch(/key=\{layout\}/);
  });

  it('shows no Cards in the sheet layout and no sheet in the cards layout', () => {
    const side = read('SidePanel.tsx');
    expect(side).toMatch(/if \(layout === 'sheet'\)/);
    expect(side).toContain('<BottomSheet');
    expect(side).toContain('<aside className="cl-panels"');
  });
});

describe('load lifecycle (10.1, 10.2, 10.3, 10.5, 10.6)', () => {
  const first = ['row-a', 'row-b', 'row-c'];
  const second = ['row-d'];
  type S = ShellLoadState<string>;
  const rowsOf = (el: ReactElement) => findAll(el, (e) => e.props.className === 'cl-skeleton-row');

  it('shows the skeleton on first load, then the list, then text only on reload, then the new list', () => {
    let lastReady: readonly string[] | null = null;
    const steps: Array<{ load: S; expectKind: string; visible: readonly string[] }> = [
      { load: { status: 'loading' }, expectKind: 'initial-loading', visible: [] },
      { load: { status: 'ready', results: first }, expectKind: 'ready', visible: first },
      { load: { status: 'loading' }, expectKind: 'reloading', visible: first },
      { load: { status: 'ready', results: second }, expectKind: 'ready', visible: second },
    ];
    for (const step of steps) {
      const visible = visibleResults(step.load, lastReady);
      const kind = loadStatusKind(step.load, lastReady, visible.length === 0);
      expect(kind).toBe(step.expectKind);
      expect(visible).toEqual(step.visible);
      if (step.load.status === 'ready') lastReady = step.load.results;
    }
  });

  it('renders a 3–8 row status region on first load and text only on reload', () => {
    const initial = LoadStatus({ kind: 'initial-loading' })!;
    expect(initial.type).toBe(SkeletonLoader);
    const reload = LoadStatus({ kind: 'reloading' })!;
    expect((reload.props as Props).role).toBe('status');
    expect(rowsOf(reload)).toHaveLength(0);
    expect(findAll(reload, (e) => e.type === SkeletonLoader)).toHaveLength(0);
  });

  it('removes all loading UI once loading finishes with success or error', () => {
    expect(LoadStatus({ kind: 'ready' })).toBeNull();
    const error = LoadStatus({ kind: 'error', message: 'down' })!;
    expect(textIn(error)).not.toContain('Loading data');
    expect(findAll(error, (e) => e.type === SkeletonLoader)).toHaveLength(0);
  });

  it('keeps the last good list through an error and recovers on a retried load', () => {
    const lastReady = first;
    const failed: S = { status: 'error', message: 'Source down.' };
    expect(visibleResults(failed, lastReady)).toEqual(first);
    expect(loadStatusKind(failed, lastReady, false)).toBe('error');
    // Retry → reloading with the list still visible → ready.
    const retry: S = { status: 'loading' };
    expect(loadStatusKind(retry, lastReady, false)).toBe('reloading');
    expect(visibleResults(retry, lastReady)).toEqual(first);
  });

  it('has an error with no earlier success show no stale rows', () => {
    const failed: S = { status: 'error', message: 'x' };
    expect(visibleResults(failed, null)).toEqual([]);
    expect(loadStatusKind(failed, null, true)).toBe('error');
  });

  it('reports empty only for a successful load with nothing in it', () => {
    expect(loadStatusKind({ status: 'ready', results: [] }, [], true)).toBe('empty');
    expect(loadStatusKind({ status: 'ready', results: first }, first, false)).toBe('ready');
  });

  it('replaces the list with the skeleton only on first load (AppShell wiring)', () => {
    const source = read('AppShell.tsx');
    expect(source).toContain("hideList={statusKind === 'initial-loading'}");
    expect(source).toContain('loadStatusKind(load, lastReady.current, items.length === 0)');
    expect(source).toContain('visibleResults(load, lastReady.current)');
  });
  it('shows the loading banner, not a data mode, on first load (AppShell wiring)', () => {
    const source = read('AppShell.tsx');
    expect(source).toContain("dataLoading={statusKind === 'initial-loading'}");
    expect(read('SidePanel.tsx')).toContain('loading={dataLoading}');
  });

  it('wires Retry to a new load attempt', () => {
    expect(read('AppShell.tsx')).toContain('onRetry={() => setAttempt((n) => n + 1)}');
  });
});

function textIn(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((n) => textIn(n as ReactNode)).join('');
  if (isValidElement<Props>(node)) return textIn(node.props.children as ReactNode);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}
