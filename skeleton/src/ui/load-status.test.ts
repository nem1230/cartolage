import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadStatusKind } from './load-state';
import { LoadStatus } from './LoadStatus';
import {
  clampSkeletonRows,
  SkeletonLoader,
  SkeletonLoaderView,
} from './SkeletonLoader';

// Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6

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

const byType = (type: string) => (el: ReactElement<Props>) => el.type === type;
const rowsOf = (el: ReactElement) => findAll(el, (e) => e.props.className === 'cl-skeleton-row');

describe('SkeletonLoaderView', () => {
  it('is a status region with the loading text', () => {
    const el = SkeletonLoaderView({});
    const props = el.props as Props;
    expect(props.role).toBe('status');
    expect(textOf(findAll(el, byType('p')))).toBe('Loading data…');
  });

  it.each([
    [0, 3],
    [1, 3],
    [3, 3],
    [5, 5],
    [8, 8],
    [20, 8],
    [Number.NaN, 5],
    [4.6, 5],
  ])('draws %s requested rows as %s placeholder rows', (requested, expected) => {
    expect(clampSkeletonRows(requested)).toBe(expected);
    expect(rowsOf(SkeletonLoaderView({ rows: requested }))).toHaveLength(expected);
  });

  it('defaults to a row count between 3 and 8', () => {
    const count = rowsOf(SkeletonLoaderView({})).length;
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThanOrEqual(8);
  });

  it('hides the placeholder rows from assistive technology and uses no inline style', () => {
    const el = SkeletonLoaderView({});
    const list = findAll(el, byType('ul'))[0]!;
    expect(list.props['aria-hidden']).toBe('true');
    expect(findAll(el, (e) => e.props.style !== undefined)).toHaveLength(0);
  });

  it('adds the static class only under reduced motion', () => {
    expect(String((SkeletonLoaderView({}).props as Props).className)).not.toContain('cl-skeleton-static');
    expect(String((SkeletonLoaderView({ reducedMotion: true }).props as Props).className)).toContain(
      'cl-skeleton-static',
    );
  });
});

describe('loadStatusKind', () => {
  const prior = ['x'];

  it('shows the skeleton only before any load has succeeded', () => {
    expect(loadStatusKind({ status: 'loading' }, null, true)).toBe('initial-loading');
    expect(loadStatusKind({ status: 'loading' }, prior, false)).toBe('reloading');
  });

  it('clears the loading status on success or error', () => {
    expect(loadStatusKind({ status: 'ready', results: prior }, prior, false)).toBe('ready');
    expect(loadStatusKind({ status: 'error', message: 'x' }, prior, false)).toBe('error');
  });

  it('reports empty for a successful load with nothing in it', () => {
    expect(loadStatusKind({ status: 'ready', results: [] }, [], true)).toBe('empty');
  });
});

describe('LoadStatus', () => {
  it('renders the skeleton on first load', () => {
    const el = LoadStatus({ kind: 'initial-loading' })!;
    expect(el.type).toBe(SkeletonLoader);
  });

  it('on reload shows status text only, with no skeleton rows', () => {
    const el = LoadStatus({ kind: 'reloading' })!;
    expect((el.props as Props).role).toBe('status');
    expect(textOf(el)).toBe('Loading data…');
    expect(rowsOf(el)).toHaveLength(0);
    expect(findAll(el, (e) => e.type === SkeletonLoader)).toHaveLength(0);
  });

  it('shows the error message and a working Retry button', () => {
    const onRetry = vi.fn();
    const el = LoadStatus({ kind: 'error', message: 'Source down.', onRetry })!;
    expect((el.props as Props).role).toBe('alert');
    expect(textOf(findAll(el, byType('p')))).toBe('Could not load data. Source down.');
    const button = findAll(el, byType('button'))[0]!;
    expect(button.props.type).toBe('button');
    expect(textOf(button)).toBe('Retry');
    (button.props.onClick as () => void)();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows the existing empty text as a status', () => {
    const el = LoadStatus({ kind: 'empty' })!;
    expect((el.props as Props).role).toBe('status');
    expect(textOf(el)).toBe('No data found for this area.');
  });

  it('renders nothing when ready', () => {
    expect(LoadStatus({ kind: 'ready' })).toBeNull();
  });

  it('uses classes only, with no inline style', () => {
    for (const kind of ['reloading', 'error', 'empty'] as const) {
      expect(findAll(LoadStatus({ kind })!, (e) => e.props.style !== undefined)).toHaveLength(0);
    }
  });
});

describe('loading, error, and empty CSS', () => {
  const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'shell.css'), 'utf8');
  const block = (selector: string) => {
    const start = css.indexOf(`${selector} {`);
    expect(start).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it('styles placeholder rows with tokens only', () => {
    const b = block('.cl-skeleton-row');
    expect(b).toContain('var(--cl-color-border)');
    expect(b).toContain('var(--cl-radius-md)');
    expect(b).toContain('var(--cl-motion-slow)');
    expect(b).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
  });

  it('keeps error and status blocks on tokens', () => {
    expect(block('.cl-status')).toContain('var(--cl-radius-md)');
    expect(block('.cl-status-error')).toContain('var(--cl-color-danger)');
  });

  it('switches the shimmer off under prefers-reduced-motion and for the static class', () => {
    const media = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce) {\n  .cl-skeleton-row'));
    expect(media).toMatch(/\.cl-skeleton-row \{[^}]*animation: none/);
    expect(block('.cl-skeleton-static .cl-skeleton-row')).toContain('animation: none');
  });
});
