import type { ComponentType } from 'react';
import type { AppConfig, BuiltinSectionId, PanelEntry, PanelProps, PanelSpec } from './types';

/** Built-in sections in their default order. */
export const BUILTIN_SECTION_IDS: readonly BuiltinSectionId[] = ['controls', 'weights', 'ranking', 'why'];

/** Default titles of the built-in sections (sentence case). */
export const BUILTIN_SECTION_TITLES: Readonly<Record<BuiltinSectionId, string>> = {
  controls: 'Area',
  weights: 'Weights',
  ranking: 'Ranking',
  why: 'Why ranked',
};

/** A `config.panels` entry with every option filled in. */
export interface ResolvedPanel<F> {
  /** The `config.panels` key. */
  id: string;
  title: string;
  component: ComponentType<PanelProps<F>>;
  defaultCollapsed: boolean;
  /** Undefined means always shown. */
  visible: ((props: PanelProps<F>) => boolean) | undefined;
}

interface SectionBase {
  /** Card id: the store key for the collapsed state. Built-ins use their id; panels `app-<key>`. */
  cardId: string;
  title: string;
  defaultCollapsed: boolean;
}

export interface BuiltinSection extends SectionBase {
  kind: 'builtin';
  id: BuiltinSectionId;
}

export interface AppPanelSection<F> extends SectionBase {
  kind: 'panel';
  /** The `config.panels` key. */
  id: string;
  component: ComponentType<PanelProps<F>>;
  visible: ((props: PanelProps<F>) => boolean) | undefined;
}

/** One side-panel section, in display order. */
export type ResolvedSection<F> = BuiltinSection | AppPanelSection<F>;

function isBuiltinId(id: unknown): id is BuiltinSectionId {
  return typeof id === 'string' && (BUILTIN_SECTION_IDS as readonly string[]).includes(id);
}

/** Function components, class components, and React's exotic components (memo, forwardRef, lazy). */
function isComponent(value: unknown): boolean {
  if (typeof value === 'function') return true;
  return typeof value === 'object' && value !== null && '$$typeof' in value;
}

/** True when a panels entry is a `PanelSpec` rather than a component. */
export function isPanelSpec<F>(entry: PanelEntry<F>): entry is PanelSpec<F> {
  return !isComponent(entry) && typeof entry === 'object' && entry !== null;
}

/** `config.panels` normalized, in key order. Plain components get their key as the title. */
export function resolvePanels<F>(config: Pick<AppConfig<F>, 'panels'>): ResolvedPanel<F>[] {
  return Object.entries(config.panels ?? {}).map(([id, entry]) => {
    if (!isPanelSpec(entry)) {
      return { id, title: id, component: entry, defaultCollapsed: false, visible: undefined };
    }
    return {
      id,
      title: entry.title ?? id,
      component: entry.component,
      defaultCollapsed: entry.defaultCollapsed === true,
      visible: entry.visible,
    };
  });
}

/**
 * Every side-panel section in display order. Without `config.layout` this is the default order:
 * controls (only when `config.controls` is set), weights, ranking, why, then the panels in key order.
 * Ids listed in `layout.order` come first; the rest keep the default order after them.
 */
export function resolveSections<F>(
  config: Pick<AppConfig<F>, 'panels' | 'layout' | 'controls'>,
): ResolvedSection<F>[] {
  const layout = config.layout ?? {};
  const hidden = new Set<string>(layout.hide ?? []);
  const collapsed = new Set<string>(layout.collapsed ?? []);

  const builtins: BuiltinSection[] = BUILTIN_SECTION_IDS.filter(
    (id) => !hidden.has(id) && (id !== 'controls' || config.controls !== undefined),
  ).map((id) => ({
    kind: 'builtin',
    id,
    cardId: id,
    title: layout.titles?.[id] ?? BUILTIN_SECTION_TITLES[id],
    defaultCollapsed: collapsed.has(id),
  }));
  const panels: AppPanelSection<F>[] = resolvePanels(config).map((p) => ({
    kind: 'panel',
    id: p.id,
    cardId: `app-${p.id}`,
    title: p.title,
    defaultCollapsed: p.defaultCollapsed,
    component: p.component,
    visible: p.visible,
  }));

  const defaults: ResolvedSection<F>[] = [...builtins, ...panels];
  const order = layout.order ?? [];
  if (order.length === 0) return defaults;

  const listed: ResolvedSection<F>[] = [];
  const taken = new Set<ResolvedSection<F>>();
  for (const id of order) {
    // A built-in id names the built-in section, so a panel keyed like one is reached only by default order.
    const match = isBuiltinId(id)
      ? builtins.find((s) => s.id === id)
      : panels.find((s) => s.id === id);
    if (match !== undefined && !taken.has(match)) {
      listed.push(match);
      taken.add(match);
    }
  }
  return [...listed, ...defaults.filter((s) => !taken.has(s))];
}

function findDuplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

function stringList(value: unknown, field: string, issues: string[]): string[] | null {
  if (value === undefined) return null;
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
    issues.push(`Invalid ${field}: expected an array of section ids`);
    return null;
  }
  return value as string[];
}

/** Issues in `config.panels` and `config.layout`, for `validateConfig`. */
export function panelLayoutIssues(config: { panels?: unknown; layout?: unknown }): string[] {
  const issues: string[] = [];
  const panelKeys: string[] = [];

  const panels = config.panels;
  if (panels !== undefined) {
    if (typeof panels !== 'object' || panels === null || Array.isArray(panels)) {
      issues.push('Invalid panels: expected an object of components or { component } entries');
    } else {
      for (const [key, entry] of Object.entries(panels as Record<string, unknown>)) {
        panelKeys.push(key);
        if (isComponent(entry)) continue;
        if (typeof entry !== 'object' || entry === null) {
          issues.push(`Invalid panel "${key}": expected a component or { component }`);
          continue;
        }
        const spec = entry as Record<string, unknown>;
        if (!isComponent(spec.component)) {
          issues.push(`Invalid panel "${key}": component must be a component function`);
        }
        if (spec.title !== undefined && (typeof spec.title !== 'string' || spec.title.trim() === '')) {
          issues.push(`Invalid panel "${key}": title must be a non-empty string`);
        }
        if (spec.defaultCollapsed !== undefined && typeof spec.defaultCollapsed !== 'boolean') {
          issues.push(`Invalid panel "${key}": defaultCollapsed must be a boolean`);
        }
        if (spec.visible !== undefined && typeof spec.visible !== 'function') {
          issues.push(`Invalid panel "${key}": visible must be a function`);
        }
      }
    }
  }

  const layout = config.layout;
  if (layout === undefined) return issues;
  if (typeof layout !== 'object' || layout === null || Array.isArray(layout)) {
    issues.push('Invalid layout: expected an object');
    return issues;
  }
  const l = layout as Record<string, unknown>;

  const order = stringList(l.order, 'layout.order', issues);
  if (order !== null) {
    const known = new Set<string>([...BUILTIN_SECTION_IDS, ...panelKeys]);
    for (const id of order) {
      if (!known.has(id)) issues.push(`Unknown section id in layout.order: "${id}"`);
    }
    for (const id of findDuplicates(order)) issues.push(`Duplicate section id in layout.order: "${id}"`);
    for (const key of panelKeys) {
      if (isBuiltinId(key)) {
        issues.push(`Panel key "${key}" is also a built-in section id, so layout.order cannot name it`);
      }
    }
  }

  for (const field of ['hide', 'collapsed'] as const) {
    const ids = stringList(l[field], `layout.${field}`, issues);
    for (const id of ids ?? []) {
      if (!isBuiltinId(id)) issues.push(`Unknown built-in section id in layout.${field}: "${id}"`);
    }
  }

  const titles = l.titles;
  if (titles !== undefined) {
    if (typeof titles !== 'object' || titles === null || Array.isArray(titles)) {
      issues.push('Invalid layout.titles: expected an object of built-in section ids to titles');
    } else {
      for (const [id, title] of Object.entries(titles as Record<string, unknown>)) {
        if (!isBuiltinId(id)) {
          issues.push(`Unknown built-in section id in layout.titles: "${id}"`);
        } else if (typeof title !== 'string' || title.trim() === '') {
          issues.push(`Invalid layout.titles.${id}: expected a non-empty string`);
        }
      }
    }
  }
  return issues;
}
