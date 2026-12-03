import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { CardView } from '../Card';
import { LoadStatus } from '../LoadStatus';
import { SkeletonLoaderView } from '../SkeletonLoader';
import { ThemeToggle } from '../ThemeToggle';
import { TooltipView } from '../Tooltip';
import { Ornament } from './Ornament';
import type { OrnamentRole } from './types';

// Feature: ui-polish, task 9.3. **Validates: Requirements 24.1, 24.4, 24.5, 24.7, 24.9**
// `react-dom` is not resolvable from `skeleton/`, so components are called directly and the
// elements they return are inspected. `Ornament` is not expanded: its element type and props are the seam.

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

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((n) => textOf(n as ReactNode)).join('');
  if (isValidElement<Props>(node)) return textOf(node.props.children as ReactNode);
  return typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}

const ornamentsIn = (node: ReactNode): ReactElement<Props>[] => findAll(node, (e) => e.type === Ornament);
const rolesIn = (node: ReactNode): OrnamentRole[] => ornamentsIn(node).map((e) => e.props.role as OrnamentRole);

const UI_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string): string => readFileSync(join(UI_DIR, file), 'utf8');

describe('theme toggle icon', () => {
  it.each(['light', 'night'] as const)('keeps the %s button name, text, and role; the icon is decorative', (theme) => {
    const el = ThemeToggle({ theme, onChange: () => {} });
    const props = el.props as Props;
    expect(props['aria-label']).toBe('Night map theme');
    expect(props.role).toBe('switch');
    expect(props['aria-checked']).toBe(theme === 'night');
    expect(rolesIn(el)).toEqual(['themeToggleIcon']);
    // The only text is the original label.
    expect(textOf(el)).toBe(theme === 'night' ? 'Night' : 'Light');
  });
});

describe('brand mark', () => {
  const source = read('SidePanel.tsx');

  it('sits beside the unchanged h1 title', () => {
    expect(source).toContain('<h1 className="cl-title">{config.title}</h1>');
    expect(source).toMatch(/<Ornament role="brandMark"[^>]*\/>\s*<h1 className="cl-title">/);
  });

  it('wraps the app config overrides around the shell and map', () => {
    const shell = read('AppShell.tsx');
    expect(shell).toContain('<OrnamentProvider ornaments={config.ornaments}>');
    expect(shell).toContain('ornaments={config.ornaments}');
  });
});

describe('divider', () => {
  const card = CardView({ id: 'why', title: 'Why ranked', collapsed: false, onToggle: () => {}, children: 'body' });

  it('sits between the card header and body without changing either', () => {
    const kids = (card.props as Props).children as ReactElement<Props>[];
    expect(kids.map((k) => k.type === Ornament ? 'divider' : k.type)).toEqual(['header', 'divider', 'div']);
    expect(rolesIn(card)).toEqual(['divider']);
    const body = findAll(card, (e) => e.props.className === 'cl-card-body')[0]!;
    expect(body.props.children).toBe('body');
  });

  it('is hidden with the collapsed card by CSS', () => {
    expect(read('shell.css')).toMatch(/\.cl-card-collapsed \.cl-divider \{[^}]*display: none/);
  });

  it('also follows the title in a sheet section', () => {
    const src = read('PanelSection.tsx');
    expect(src).toMatch(/<\/h2>\s*<Ornament role="divider"/);
  });
});

describe('loader, empty, and error ornaments', () => {
  it('shows the loader with the loading text on first load and on reload, text unchanged', () => {
    const initial = SkeletonLoaderView({});
    expect(rolesIn(initial)).toEqual(['loader']);
    expect(textOf(findAll(initial, (e) => e.type === 'p'))).toBe('Loading data…');
    const reload = LoadStatus({ kind: 'reloading' })!;
    expect(rolesIn(reload)).toEqual(['loader']);
    expect(textOf(reload)).toBe('Loading data…');
  });

  it('shows the error ornament outside the message paragraph and keeps Retry', () => {
    const el = LoadStatus({ kind: 'error', message: 'Source down.' })!;
    expect(rolesIn(el)).toEqual(['errorState']);
    expect(textOf(findAll(el, (e) => e.type === 'p'))).toBe('Could not load data. Source down.');
    expect(textOf(findAll(el, (e) => e.type === 'button'))).toBe('Retry');
  });

  it('shows the empty ornament and keeps the empty text', () => {
    const el = LoadStatus({ kind: 'empty' })!;
    expect(rolesIn(el)).toEqual(['emptyState']);
    expect(textOf(el)).toBe('No data found for this area.');
  });

  it('draws no ornament when ready', () => {
    expect(LoadStatus({ kind: 'ready' })).toBeNull();
  });
});

describe('tooltip cap', () => {
  it('adds the cap ornament and keeps the text', () => {
    const el = TooltipView({ content: { itemId: 'a', text: 'Hello', anchor: { x: 0, y: 0 } } })!;
    expect(rolesIn(el)).toEqual(['tooltipCap']);
    expect(textOf(el)).toBe('Hello');
  });
});

describe('every placement passes only a role and a class', () => {
  const files = ['SidePanel.tsx', 'ThemeToggle.tsx', 'Card.tsx', 'PanelSection.tsx', 'LoadStatus.tsx', 'SkeletonLoader.tsx', 'Tooltip.tsx'];
  it.each(files)('%s places Ornament without tabIndex, aria-label, title, or style', (file) => {
    const uses = read(file).match(/<Ornament\b[^>]*\/>/g) ?? [];
    expect(uses.length).toBeGreaterThan(0);
    for (const use of uses) expect(use).not.toMatch(/tabIndex|aria-|title=|style=|onClick/);
  });
});

describe('ornament CSS', () => {
  const css = read('shell.css');

  it('sets the accent custom property from the accent token', () => {
    expect(css).toMatch(/\.cl-ornament \{[^}]*--cl-ornament-accent: var\(--cl-color-accent\)/);
  });

  it('shows the loader end state under reduced motion and the static class', () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.cl-loader > svg \{[^}]*animation: none/);
    expect(css).toMatch(/\.cl-skeleton-static \.cl-loader > svg \{[^}]*animation: none/);
  });

  it('times the loader with a motion token only', () => {
    const start = css.indexOf('.cl-loader > svg {');
    const block = css.slice(start, css.indexOf('}', start));
    expect(block).toContain('var(--cl-motion-slow)');
    expect(block).not.toMatch(/\d+m?s\b/);
  });
});
