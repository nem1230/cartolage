/**
 * Row-action slot of the ranked list (Req 19.8, generic part). The workspace has no DOM in the
 * skeleton, so this file replaces `useState`, `useRef` and `useEffect` with a small in-memory
 * runtime, calls the real `RankedList` function, and drives the handlers it puts on the element
 * tree with plain event objects. Not covered: real focus movement and real event dispatch.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import type { ScoredItem } from '../scoring/index';
import { parseRules } from '../testing/static-scan';
import type { RankedListProps, RowActionProps } from './RankedList';

const rt = vi.hoisted(() => ({
  slots: [] as { value: unknown }[],
  cursor: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const slotAt = (init: () => unknown): { value: unknown } => {
    const i = rt.cursor++;
    rt.slots[i] ??= { value: init() };
    return rt.slots[i] as { value: unknown };
  };
  return {
    ...actual,
    useState: ((initial: unknown) => {
      const slot = slotAt(() => (typeof initial === 'function' ? (initial as () => unknown)() : initial));
      return [
        slot.value,
        (next: unknown) => {
          slot.value = typeof next === 'function' ? (next as (v: unknown) => unknown)(slot.value) : next;
        },
      ];
    }) as unknown as typeof actual.useState,
    useRef: ((initial: unknown) => slotAt(() => ({ current: initial })).value) as unknown as typeof actual.useRef,
    useEffect: (() => undefined) as unknown as typeof actual.useEffect,
  };
});

const { RankedList } = await import('./RankedList');

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(join(UI_DIR, file), 'utf8');

interface Thing {
  name: string;
}
type Props = Record<string, unknown>;
type Handler = (e: unknown) => void;

function scored(id: string, rank: number): ScoredItem<Thing> {
  return { id, item: { name: `Thing ${id}` }, rank, score: 100 - rank, contributions: [] };
}
const ITEMS = [scored('a', 1), scored('b', 2), scored('c', 3)];

function findAll(node: ReactNode, pred: (el: ReactElement<Props>) => boolean, out: ReactElement<Props>[] = []) {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child as ReactNode, pred, out);
  } else if (isValidElement<Props>(node)) {
    if (pred(node)) out.push(node);
    findAll(node.props.children as ReactNode, pred, out);
  }
  return out;
}

/** Children of an element as a flat list, without null, undefined, and booleans. */
function childList(el: ReactElement<Props>): ReactNode[] {
  return [el.props.children as ReactNode].flat(Infinity as 1).filter((c) => c !== null && c !== undefined && c !== false);
}

/** A plain description of an element tree: functions become "fn", so two renders can be compared. */
function describeTree(node: ReactNode): unknown {
  if (Array.isArray(node)) return node.map((n) => describeTree(n as ReactNode));
  if (!isValidElement<Props>(node)) return node;
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node.props)) {
    if (k === 'children') continue;
    // The list id comes from a module counter, so it differs between renders.
    props[k] = typeof v === 'function' ? 'fn' : typeof v === 'string' ? v.replace(/cl-ranked-\d+/, 'cl-ranked-N') : v;
  }
  return {
    type: typeof node.type === 'string' ? node.type : (node.type as { name?: string }).name,
    key: node.key,
    props,
    children: describeTree(node.props.children as ReactNode),
  };
}

interface Spies {
  onSelect: Mock<(id: string) => void>;
  onHover: Mock<(id: string | null) => void>;
  onFocusItem: Mock<(id: string | null) => void>;
}

function setup(extra: Partial<RankedListProps<Thing>> = {}, selectedId: string | null = null) {
  const spies: Spies = {
    onSelect: vi.fn<(id: string) => void>(),
    onHover: vi.fn<(id: string | null) => void>(),
    onFocusItem: vi.fn<(id: string | null) => void>(),
  };
  const render = (): ReactElement<Props> => {
    rt.cursor = 0;
    return (RankedList as unknown as (p: RankedListProps<Thing>) => ReactElement<Props>)({
      items: ITEMS,
      getLabel: (t) => t.name,
      selectedId,
      ...spies,
      ...extra,
    });
  };
  const ul = (): ReactElement<Props> => render();
  const rows = (): ReactElement<Props>[] => findAll(ul(), (el) => el.type === 'li');
  const activeId = (): string | undefined => {
    const r = rows().find((li) => String(li.props.className).includes('cl-active'));
    return r?.key === null || r === undefined ? undefined : String(r.key);
  };
  return { spies, ul, rows, activeId };
}

/** An event target that answers `closest('.cl-row-actions')` like a node inside (or outside) the actions. */
const node = (insideActions: boolean): object => ({
  closest: (selector: string) => (insideActions && selector === '.cl-row-actions' ? {} : null),
});

function Action(_props: RowActionProps<Thing>): ReactElement {
  return createElement('button', { type: 'button' }, 'Act');
}

beforeEach(() => {
  rt.slots.length = 0;
  rt.cursor = 0;
});

describe('row actions render', () => {
  it('puts the actions last in every row, in .cl-row-actions, with the item and the selected flag', () => {
    const { rows } = setup({ rowActions: Action }, 'b');
    const lis = rows();
    expect(lis).toHaveLength(3);
    lis.forEach((li, i) => {
      const children = childList(li) as ReactElement<Props>[];
      expect(children.map((c) => c.props.className)).toEqual(['cl-rank', 'cl-label', 'cl-score', 'cl-row-actions']);
      const wrapper = children[3] as ReactElement<Props>;
      expect(wrapper.type).toBe('span');
      const actions = childList(wrapper) as ReactElement<RowActionProps<Thing>>[];
      expect(actions).toHaveLength(1);
      expect(actions[0]?.type).toBe(Action);
      expect(actions[0]?.props).toEqual({ item: ITEMS[i]?.item, selected: ITEMS[i]?.id === 'b' });
    });
  });

  it('renders no wrapper and no extra attributes when rowActions is undefined', () => {
    const omitted = setup({}, 'b');
    const first = describeTree(omitted.ul());
    rt.slots.length = 0;
    const explicit = setup({ rowActions: undefined }, 'b');
    const second = describeTree(explicit.ul());
    expect(second).toEqual(first);
    expect(JSON.stringify(first)).not.toContain('cl-row-actions');
    for (const li of omitted.rows()) {
      expect(childList(li).map((c) => (c as ReactElement<Props>).props.className)).toEqual([
        'cl-rank',
        'cl-label',
        'cl-score',
      ]);
      expect(Object.keys(li.props).sort()).toEqual(
        ['aria-label', 'aria-selected', 'children', 'className', 'id', 'onClick', 'onMouseEnter', 'ref', 'role'].sort(),
      );
    }
    expect(Object.keys(omitted.ul().props).sort()).toEqual(
      [
        'aria-activedescendant',
        'aria-label',
        'children',
        'className',
        'onBlur',
        'onFocus',
        'onKeyDown',
        'onMouseLeave',
        'role',
        'tabIndex',
      ].sort(),
    );
  });
});

describe('clicks', () => {
  it('ignores a click inside the actions: no onSelect, no active-index change', () => {
    const { spies, rows, activeId } = setup({ rowActions: Action });
    expect(activeId()).toBe('a');
    (rows()[2]?.props.onClick as Handler)({ target: node(true) });
    expect(spies.onSelect).not.toHaveBeenCalled();
    expect(activeId()).toBe('a');
  });

  it('still selects when the click is on the rest of the row', () => {
    const { spies, rows, activeId } = setup({ rowActions: Action });
    (rows()[2]?.props.onClick as Handler)({ target: node(false) });
    expect(spies.onSelect).toHaveBeenCalledExactlyOnceWith('c');
    expect(activeId()).toBe('c');
  });

  it('selects on a plain click when no slot is configured', () => {
    const { spies, rows } = setup();
    (rows()[1]?.props.onClick as Handler)({ target: node(false) });
    expect(spies.onSelect).toHaveBeenCalledExactlyOnceWith('b');
  });
});

describe('keys', () => {
  const key = (k: string, target: unknown, currentTarget: unknown) => ({
    key: k,
    target,
    currentTarget,
    preventDefault: vi.fn(),
  });

  it.each(['Enter', ' '])('does not select or prevent default for %j pressed on a control in the actions', (k) => {
    const { spies, ul } = setup({ rowActions: Action });
    const list = ul();
    const e = key(k, node(true), {});
    (list.props.onKeyDown as Handler)(e);
    expect(spies.onSelect).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('ignores arrow keys, Home and End pressed on a control in the actions', () => {
    const { spies, ul, activeId } = setup({ rowActions: Action });
    for (const k of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      const e = key(k, node(true), {});
      (ul().props.onKeyDown as Handler)(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    expect(activeId()).toBe('a');
    expect(spies.onHover).not.toHaveBeenCalled();
  });

  it.each(['Enter', ' '])('still selects the active row for %j pressed on the list itself', (k) => {
    const { spies, ul } = setup({ rowActions: Action });
    const list = {};
    const e = key(k, list, list);
    (ul().props.onKeyDown as Handler)(e);
    expect(spies.onSelect).toHaveBeenCalledExactlyOnceWith('a');
    expect(e.preventDefault).toHaveBeenCalledOnce();
  });

  it('still moves the active row with the arrow keys on the list itself', () => {
    const { ul, activeId } = setup({ rowActions: Action });
    const list = {};
    (ul().props.onKeyDown as Handler)(key('ArrowDown', list, list));
    expect(activeId()).toBe('b');
    (ul().props.onKeyDown as Handler)(key('End', list, list));
    expect(activeId()).toBe('c');
  });
});

describe('focus', () => {
  const inside = (): object => ({});
  const list = (contains: (n: unknown) => boolean): { contains: (n: unknown) => boolean } => ({ contains });

  it('does not treat focus moving from the list into an action, or between actions, as leaving', () => {
    const { spies, ul } = setup({ rowActions: Action });
    const target = inside();
    const host = list((n) => n === target);
    (ul().props.onBlur as Handler)({ target: host, currentTarget: host, relatedTarget: target });
    (ul().props.onBlur as Handler)({ target: inside(), currentTarget: host, relatedTarget: target });
    expect(spies.onHover).not.toHaveBeenCalled();
    expect(spies.onFocusItem).not.toHaveBeenCalled();
  });

  it('clears the highlight when focus leaves the list, or goes nowhere', () => {
    const { spies, ul } = setup({ rowActions: Action });
    const host = list(() => false);
    (ul().props.onBlur as Handler)({ target: host, currentTarget: host, relatedTarget: {} });
    expect(spies.onHover).toHaveBeenLastCalledWith(null);
    expect(spies.onFocusItem).toHaveBeenLastCalledWith(null);
    spies.onHover.mockClear();
    spies.onFocusItem.mockClear();
    (ul().props.onBlur as Handler)({ target: inside(), currentTarget: host, relatedTarget: null });
    expect(spies.onHover).toHaveBeenCalledExactlyOnceWith(null);
    expect(spies.onFocusItem).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('ignores focus that lands on a control inside an action, and handles focus on the list itself', () => {
    const { spies, ul, activeId } = setup({ rowActions: Action }, 'c');
    const host = {};
    (ul().props.onFocus as Handler)({ target: inside(), currentTarget: host });
    expect(spies.onFocusItem).not.toHaveBeenCalled();
    expect(activeId()).toBe('a');
    (ul().props.onFocus as Handler)({ target: host, currentTarget: host });
    expect(spies.onFocusItem).toHaveBeenCalledExactlyOnceWith('c');
    expect(activeId()).toBe('c');
  });
});

describe('wiring', () => {
  it('SidePanel passes config.rowActions to RankedList', () => {
    const side = read('SidePanel.tsx');
    expect(side).toMatch(/<RankedList[\s\S]*?rowActions=\{config\.rowActions\}[\s\S]*?\/>/);
  });

  it('exports RowActionProps from the UI index and types AppConfig.rowActions with it', () => {
    expect(read('index.ts')).toMatch(/export type \{[^}]*\bRowActionProps\b[^}]*\} from '\.\/RankedList'/);
    expect(readFileSync(join(UI_DIR, '..', 'config', 'types.ts'), 'utf8')).toMatch(
      /rowActions\?: ComponentType<RowActionProps<F>>/,
    );
  });

  it('styles .cl-row-actions with a flex row, a gap token, an auto start margin, and no fixed size', () => {
    const rule = parseRules(read('shell.css')).find((r) => r.selectors.includes('.cl-row-actions'));
    expect(rule).toBeDefined();
    expect(rule?.decls.get('display')).toBe('flex');
    expect(rule?.decls.get('flex')).toBe('none');
    expect(rule?.decls.get('gap')).toMatch(/^var\(--cl-space-/);
    expect(rule?.decls.get('margin-inline-start')).toBe('auto');
    expect(rule?.decls.has('width')).toBe(false);
  });

});
