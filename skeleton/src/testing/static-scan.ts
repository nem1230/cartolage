// Static-scan helpers for the accessibility and styling audits. Pure text parsing, no app words.
// Shared by the skeleton audit and the per-app audits.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function walk(dir: string, ext: string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full, ext));
    else if (ext.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

export const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

export interface CssRule {
  selectors: string[];
  decls: Map<string, string>;
}

/** Flat list of innermost rules (at-rule wrappers are skipped, their inner rules are kept). */
export function parseRules(css: string): CssRule[] {
  const rules: CssRule[] = [];
  for (const m of stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (m[1] ?? '').split(',').map((s) => s.trim().replace(/\s+/g, ' ')).filter((s) => s !== '');
    const decls = new Map<string, string>();
    for (const d of (m[2] ?? '').split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls.set(d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim());
    }
    rules.push({ selectors, decls });
  }
  return rules;
}


/** Length in CSS px. Percentages count as satisfied (`Infinity`); anything else is NaN. */
export function toPx(value: string | undefined): number {
  if (value === undefined) return 0;
  const m = /^(-?\d*\.?\d+)(rem|px|%)$/.exec(value.trim());
  if (m === null) return Number.NaN;
  const n = Number(m[1]);
  return m[2] === 'rem' ? n * 16 : m[2] === '%' ? Number.POSITIVE_INFINITY : n;
}

/** Largest declared min-size or size along an axis, over every rule that matches one of the selectors. */
export function declaredSize(rules: CssRule[], selectors: string[], axis: 'width' | 'height'): number {
  let best = 0;
  for (const rule of rules) {
    if (!rule.selectors.some((s) => selectors.includes(s))) continue;
    for (const prop of [`min-${axis}`, axis]) {
      const px = toPx(rule.decls.get(prop));
      if (Number.isNaN(px)) return Number.NaN;
      best = Math.max(best, px);
    }
  }
  return best;
}

export interface Tag {
  name: string;
  attrs: string;
  /** Source text from the tag start to 400 characters on, for context checks. */
  window: string;
}

/** Lowercase JSX opening tags with their attribute text. Tracks braces and quotes inside attributes. */
export function parseTags(src: string): Tag[] {
  const tags: Tag[] = [];
  for (const m of src.matchAll(/(?<![\w$])<([a-z][a-z0-9]*)(?=[\s/>])/g)) {
    const start = (m.index ?? 0) + m[0].length;
    let depth = 0;
    let quote: string | null = null;
    let i = start;
    for (; i < src.length; i++) {
      const c = src[i] ?? '';
      if (quote !== null) {
        if (c === quote && src[i - 1] !== '\\') quote = null;
      } else if (c === '"' || c === "'" || c === '`') quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0 && src[i - 1] !== '=') break;
    }
    tags.push({ name: m[1] ?? '', attrs: src.slice(start, i), window: src.slice(m.index ?? 0, (m.index ?? 0) + 400) });
  }
  return tags;
}

/** Text of the `{...}` block that starts at `open` (index of `{`), braces balanced. */
export function braceBlock(src: string, open: number): string {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open + 1, i);
  }
  return src.slice(open + 1);
}

/** Property names of an object-literal body (top level keys, shorthand not expected). */
export function objectKeys(body: string): string[] {
  return [...body.matchAll(/(?:^|[,{\s])([A-Za-z_$][\w$]*)\s*:(?!:)/g)].map((m) => m[1] ?? '');
}

/** Keys set by every inline `style` in a source string. `unresolved` lists styles that cannot be read. */
export function inlineStyleKeys(src: string): { keys: string[]; unresolved: string[] } {
  const keys: string[] = [];
  const unresolved: string[] = [];
  for (const m of src.matchAll(/\bstyle=/g)) {
    const at = (m.index ?? 0) + m[0].length;
    if (src[at] === '"' || src[at] === "'") {
      // Static markup string, e.g. inside an SVG asset.
      const end = src.indexOf(src[at] as string, at + 1);
      const body = src.slice(at + 1, end);
      keys.push(...[...body.matchAll(/([\w-]+)\s*:/g)].map((k) => k[1] ?? ''));
      continue;
    }
    if (src[at] !== '{') {
      unresolved.push(src.slice(at, at + 40));
      continue;
    }
    const inner = braceBlock(src, at).trim();
    if (inner.startsWith('{')) {
      keys.push(...objectKeys(braceBlock(inner, 0)));
      continue;
    }
    // `style={name}`: read the object literal assigned to `name` in the same file.
    const def = new RegExp(`const\\s+${inner}\\b[^=]*=\\s*\\{`).exec(src);
    if (def === null) unresolved.push(`style={${inner}}`);
    else keys.push(...objectKeys(braceBlock(src, (def.index ?? 0) + def[0].length - 1)));
  }
  return { keys, unresolved };
}
