import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BottomSheetView } from './BottomSheet';
import { CardView } from './Card';

// Validates: Requirements 6.3, 6.4, 6.6, 6.9, 6.10

type Props = Record<string, unknown>;

/** Depth-first search of an element tree (no rendering needed). */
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

function card(collapsed: boolean, onToggle = vi.fn()) {
  const el = CardView({ id: 'why', title: 'Why ranked', collapsed, onToggle, children: 'body text' });
  const button = findAll(el, byType('button'))[0]!;
  const body = findAll(el, (e) => e.props.className === 'cl-card-body')[0]!;
  return { el, button, body, onToggle };
}

describe('CardView', () => {
  it('shows the body and reports aria-expanded=true when expanded', () => {
    const { button, body } = card(false);
    expect(button.props['aria-expanded']).toBe(true);
    expect(body.props.hidden).toBe(false);
    expect(button.props['aria-controls']).toBe(body.props.id);
  });

  it('hides the body, keeps the header and button, and reports aria-expanded=false when collapsed', () => {
    const { el, button, body } = card(true);
    expect(button.props['aria-expanded']).toBe(false);
    expect(body.props.hidden).toBe(true);
    expect(findAll(el, byType('header'))).toHaveLength(1);
    expect(findAll(el, byType('h2'))).toHaveLength(1);
    expect(body.props.children).toBe('body text'); // content stays mounted
  });

  it('toggles through the button click and uses a real button, so focus is not moved', () => {
    const { button, onToggle } = card(false);
    expect(button.props.type).toBe('button');
    (button.props.onClick as () => void)();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('keeps the button at the same position in the tree whether collapsed or not', () => {
    const open = card(false).el;
    const closed = card(true).el;
    const headerButton = (el: ReactElement) => findAll(el, byType('header'))[0]!.props.children;
    const a = headerButton(open) as ReactElement[];
    const b = headerButton(closed) as ReactElement[];
    expect(a.map((c) => c.type)).toEqual(b.map((c) => c.type));
  });

  it('is styled by classes only, with no inline style', () => {
    const { el } = card(false);
    expect(findAll(el, (e) => e.props.style !== undefined)).toHaveLength(0);
  });
});

describe('BottomSheetView', () => {
  function sheet(height: 'peek' | 'half' | 'full', onCycle = vi.fn()) {
    const el = BottomSheetView({ height, onCycle, children: 'content' });
    return {
      el,
      handle: findAll(el, byType('button'))[0]!,
      live: findAll(el, (e) => e.props.role === 'status')[0]!,
      onCycle,
    };
  }

  it.each(['peek', 'half', 'full'] as const)('uses a CSS class for the %s height', (height) => {
    const { el } = sheet(height);
    expect((el.props as Props).className).toContain(`cl-sheet-${height}`);
    expect(findAll(el, (e) => e.props.style !== undefined)).toHaveLength(0);
  });

  it('exposes the height name in the handle name and a polite live region', () => {
    for (const height of ['peek', 'half', 'full'] as const) {
      const { handle, live } = sheet(height);
      expect(handle.props['aria-label']).toContain(height);
      expect(live.props['aria-live']).toBe('polite');
      expect(live.props.children).toBe(`Panel height: ${height}`);
    }
  });

  it('calls onCycle from the handle button', () => {
    const { handle, onCycle } = sheet('peek');
    expect(handle.props.type).toBe('button');
    (handle.props.onClick as () => void)();
    expect(onCycle).toHaveBeenCalledTimes(1);
  });
});

describe('card and sheet CSS', () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'shell.css'), 'utf8');
  const block = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)));

  it('draws the card with a >= 92% opaque surface and the card tokens', () => {
    const b = block('.cl-card');
    const mix = /color-mix\(in srgb, var\(--cl-color-surface\) (\d+)%, transparent\)/.exec(b);
    expect(Number(mix?.[1])).toBeGreaterThanOrEqual(92);
    expect(b).toContain('var(--cl-elevation-card)');
    expect(b).toContain('blur(var(--cl-blur))');
    expect(b).toContain('var(--cl-radius-lg)');
  });

  it('sets sheet heights with a --cl-sheet-height variable per class', () => {
    for (const h of ['peek', 'half', 'full']) expect(block(`.cl-sheet-${h}`)).toContain('--cl-sheet-height');
  });
});
