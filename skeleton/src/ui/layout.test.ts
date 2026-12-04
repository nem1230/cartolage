import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { Card } from './Card';
import { layoutModeFor, SHEET_QUERY } from './layout-mode';
import { PanelSection } from './PanelSection';

// Validates: Requirements 4.3, 4.6, 6.1, 6.2, 6.5, 6.7, 6.10, 13.3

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

/** Declarations of the first rule whose selector is exactly `selector`. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
}

describe('layout mode', () => {
  it('uses the Bottom_Sheet below 768 CSS px and Cards otherwise', () => {
    expect(layoutModeFor(true)).toBe('sheet');
    expect(layoutModeFor(false)).toBe('cards');
    expect(SHEET_QUERY).toBe('(max-width: 767.98px)');
  });
});

describe('PanelSection', () => {
  it('renders a Card in the cards layout', () => {
    const el = PanelSection({ id: 'weights', title: 'Weights', layout: 'cards', children: 'body' });
    expect(el.type).toBe(Card);
    expect(el.props).toMatchObject({ id: 'weights', title: 'Weights' });
  });

  it('renders a titled section with no Card in the sheet layout', () => {
    const el = PanelSection({ id: 'weights', title: 'Weights', layout: 'sheet', children: 'body' });
    expect(el.type).toBe('section');
    const heading = findAll(el, (e) => e.type === 'h2')[0]!;
    expect(heading.props.children).toBe('Weights');
    expect((el.props as Props)['aria-labelledby']).toBe(heading.props.id);
    expect(findAll(el, (e) => e.type === Card)).toHaveLength(0);
  });
});

describe('SidePanel structure', () => {
  const source = read('SidePanel.tsx');

  it('renders one sections fragment in both layouts, so content and state are the same', () => {
    expect(source).toMatch(/<BottomSheet label=\{PANELS_LABEL\}>\s*\{header\}\s*\{sections\}\s*<\/BottomSheet>/);
    expect(source).toMatch(/<aside className="cl-panels" aria-label=\{PANELS_LABEL\}>\s*\{header\}\s*\{sections\}\s*<\/aside>/);
    expect(source).toContain("const PANELS_LABEL = 'Controls and results'");
  });

  it('keeps every existing panel and puts each one in a PanelSection', () => {
    for (const part of [
      '<Controls',
      '<WeightSliders',
      '<RankedList',
      '<WhyPanel',
      '<Panel selected={selected} items={items} />',
      'aria-label={name}',
    ]) {
      expect(source).toContain(part);
    }
    // Task 6.1: the layer switcher moved out of a PanelSection into the Legend_Card (6 -> 5).
    expect(source.match(/<PanelSection\b/g)?.length).toBe(5);
  });

  it('keeps the title as h1 with the theme toggle and the data-mode banner', () => {
    expect(source).toContain('<h1 className="cl-title">{config.title}</h1>');
    expect(source).toContain('<ThemeToggle');
    expect(source).toContain('<DataModeBanner');
  });
  it('hands the adapters\' data label to the banner, and AppShell derives it from the results', () => {
    expect(source).toContain('label: dataLabel');
    expect(read('AppShell.tsx')).toContain('dataLabelFor(results, dataMode)');
  });
});

describe('AppShell structure', () => {
  const source = read('AppShell.tsx');

  it('draws the map full-bleed and hands the panels to SidePanel', () => {
    expect(source).toContain('className={`cl-shell cl-shell-${layout}`}');
    expect(source).toContain('<div className="cl-map-col">');
    expect(source).not.toContain('cl-side-col');
    expect(source).toContain('status={status}');
  });

  it('keeps the loading, error, and empty states with their roles, text, and Retry', () => {
    // The markup moved from AppShell into LoadStatus and SkeletonLoader (task 3.3); AppShell renders them.
    expect(source).toContain('<LoadStatus');
    const states = `${read('LoadStatus.tsx')}\n${read('SkeletonLoader.tsx')}`;
    expect(states).toContain('role="status"');
    expect(states).toContain('role="alert"');
    expect(states).toContain('Loading data…');
    expect(states).toContain('No data found for this area.');
    expect(states).toContain('Retry');
  });
});

describe('no themable inline styles in shell components (6.10, 13.3)', () => {
  const files = [
    'AppShell.tsx',
    'SidePanel.tsx',
    'PanelSection.tsx',
    'RankedList.tsx',
    'WeightSliders.tsx',
    'WhyPanel.tsx',
    'DataModeBanner.tsx',
    'Card.tsx',
    'BottomSheet.tsx',
  ];
  it.each(files)('%s has no style attribute', (file) => {
    expect(read(file)).not.toMatch(/\bstyle=/);
  });
});

describe('shell CSS', () => {
  it('fills the viewport with a dvh height after the vh fallback (no page scroll)', () => {
    const shell = rule('.cl-shell');
    expect(shell).toMatch(/height:\s*100vh;\s*height:\s*100dvh;/);
    expect(shell).toContain('overflow: hidden');
    expect(shell).not.toContain('grid-template');
  });

  it('draws the map at full width and height behind the panels', () => {
    const map = rule('.cl-map-col');
    expect(map).toContain('position: absolute');
    expect(map).toContain('inset: 0');
  });

  it('floats the card stack over the map, clear of the bottom attribution, and passes clicks through gaps', () => {
    const stack = rule('.cl-panels');
    expect(stack).toContain('position: absolute');
    expect(stack).toContain('bottom: var(--cl-space-2xl)');
    expect(stack).toContain('overflow-y: auto');
    expect(stack).toContain('pointer-events: none');
    expect(rule('.cl-panels > *')).toContain('pointer-events: auto');
  });

  it('limits card height so the body scrolls', () => {
    expect(rule('.cl-panels .cl-card')).toContain('max-height: var(--cl-card-max-height)');
    expect(rule('.cl-card-body')).toContain('overflow-y: auto');
    expect(css).toMatch(/--cl-card-max-height:\s*calc\(100dvh/);
  });

  it('has no side column or 720px breakpoint left', () => {
    expect(css).not.toContain('.cl-side-col');
    expect(css).not.toContain('max-width: 720px');
  });

  it('uses dvh sheet heights under @supports, with vh as the fallback', () => {
    expect(rule('.cl-sheet-half')).toContain('50vh');
    expect(css).toMatch(/@supports \(height: 100dvh\)[\s\S]*\.cl-sheet-half[\s\S]*50dvh/);
    expect(css).toMatch(/@supports \(height: 100dvh\)[\s\S]*\.cl-sheet-full[\s\S]*100dvh/);
  });

  it('lifts the map attribution above the sheet in the sheet layout', () => {
    expect(rule('.cl-shell-sheet .maplibregl-ctrl-bottom-right')).toContain('bottom: var(--cl-sheet-peek-height)');
  });

  it('shows a 2px accent focus ring with a 2px offset on every control', () => {
    const selectorStart = css.indexOf('.cl-shell :focus-visible');
    const body = css.slice(css.indexOf('{', selectorStart), css.indexOf('}', selectorStart));
    expect(body).toContain('outline: 2px solid var(--cl-color-accent)');
    expect(body).toContain('outline-offset: 2px');
  });

  it('gives buttons and sliders a target of at least 24 CSS px (1.5rem)', () => {
    expect(rule('.cl-button')).toContain('min-height: 1.5rem');
    expect(rule('.cl-button')).toContain('min-width: 1.5rem');
    expect(rule('.cl-weight-input')).toContain('min-height: 1.5rem');
    expect(rule('.cl-layer-option')).toContain('min-height: 1.5rem');
  });

  it('sets the display font on h1-h3 and the UI font elsewhere, with tabular numerals', () => {
    expect(css).toMatch(/\.cl-shell h1,\s*\.cl-shell h2,\s*\.cl-shell h3\s*\{[^}]*font-family: var\(--cl-font-display\)/);
    expect(rule('.cl-card-title')).toContain('font-family: var(--cl-font-display)');
    expect(rule('.cl-shell')).toContain('font-family: var(--cl-font-ui)');
    expect(rule('.cl-shell')).toContain('font-variant-numeric: tabular-nums');
  });

  it('colors the demo banner with the notice pair, not danger', () => {
    const demo = rule('.cl-data-mode-demo');
    expect(demo).toContain('var(--cl-color-notice)');
    expect(demo).toContain('var(--cl-color-noticeText)');
    expect(demo).not.toContain('danger');
  });

  it('styles the loading banner neutrally, with no notice or danger color', () => {
    const loading = rule('.cl-data-mode-loading');
    expect(loading).toContain('var(--cl-color-textMuted)');
    expect(loading).not.toContain('notice');
    expect(loading).not.toContain('danger');
  });
  it('does not select by aria-label', () => {
    expect(css).not.toMatch(/\[aria-label/);
  });
});
