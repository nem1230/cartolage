// Heading consistency: card and section titles are h2 with the shell title classes, every heading
// inside a card is an h3 with `cl-subheading`, and no stylesheet restyles those classes. Scans the
// skeleton UI sources and, when present, every app's panel sources and stylesheets.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseRules, parseTags, walk } from '../testing/static-scan';

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const SKELETON_SRC = join(UI_DIR, '..');
const ROOT = join(SKELETON_SRC, '..', '..');
const APPS_DIR = join(ROOT, 'apps');

const isSource = (f: string): boolean => !/\.test\.tsx?$/.test(f);
const appDirs = existsSync(APPS_DIR)
  ? readdirSync(APPS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(APPS_DIR, d.name, 'src')))
      .map((d) => join(APPS_DIR, d.name, 'src'))
  : [];
const skeletonUi = walk(UI_DIR, ['.tsx']).filter(isSource);
const appPanels = appDirs.flatMap((src) => {
  const panels = join(src, 'panels');
  return existsSync(panels) ? walk(panels, ['.tsx']).filter(isSource) : [];
});
const appCss = appDirs.flatMap((src) => walk(src, ['.css']));

const rel = (f: string): string => relative(ROOT, f);
const read = (f: string): string => readFileSync(f, 'utf8');
/** Static `className="..."` classes of a JSX tag's attribute text; null when not a plain string. */
function classesOf(attrs: string): string[] | null {
  const m = /className=(?:"([^"]*)"|'([^']*)'|\{\s*['"`]([^'"`$]*)['"`]\s*\})/.exec(attrs);
  if (m === null) return null;
  return (m[1] ?? m[2] ?? m[3] ?? '').split(/\s+/).filter((c) => c !== '');
}
const headings = (files: string[], names: string[]) =>
  files.flatMap((f) => parseTags(read(f)).filter((t) => names.includes(t.name)).map((t) => ({ file: rel(f), tag: t })));

const TYPE_PROPS = ['font', 'font-size', 'font-weight', 'font-family'];

describe('heading levels', () => {
  it('scans the skeleton UI and every app panel folder', () => {
    expect(skeletonUi.length).toBeGreaterThan(0);
    if (appDirs.length > 0) expect(appPanels.length).toBeGreaterThan(0);
  });

  it('uses no h4, h5, or h6 in the skeleton UI or app panels', () => {
    const found = headings([...skeletonUi, ...appPanels], ['h4', 'h5', 'h6']).map((h) => `${h.file}: <${h.tag.name}`);
    expect(found).toEqual([]);
  });

  it('gives every h3 the cl-subheading class', () => {
    const missing = headings([...skeletonUi, ...appPanels], ['h3'])
      .filter((h) => !(classesOf(h.tag.attrs) ?? []).includes('cl-subheading'))
      .map((h) => `${h.file}: <h3${h.tag.attrs}>`);
    expect(missing).toEqual([]);
    expect(headings(skeletonUi, ['h3']).length).toBeGreaterThan(0);
    if (appDirs.length > 0) expect(headings(appPanels, ['h3']).length).toBeGreaterThan(0);
  });

  it('keeps card and section titles as h2 with the shell title classes, and app panels below h2', () => {
    const titles = headings(skeletonUi, ['h2']).filter((h) => {
      const classes = classesOf(h.tag.attrs) ?? [];
      return !classes.includes('cl-card-title') && !classes.includes('cl-section-title');
    });
    expect(titles.map((h) => `${h.file}: <h2${h.tag.attrs}>`)).toEqual([]);
    // The Card around an app panel carries its h2; the panel starts at h3.
    expect(headings(appPanels, ['h1', 'h2']).map((h) => `${h.file}: <${h.tag.name}`)).toEqual([]);
  });
});

describe('heading styles', () => {
  const shellRules = parseRules(read(join(UI_DIR, 'shell.css')));
  const shellRule = (selector: string) => shellRules.find((r) => r.selectors.includes(selector));

  it('defines cl-subheading and cl-hint in the shell with tokens only', () => {
    const sub = shellRule('.cl-subheading');
    expect(sub?.decls.get('font-family')).toBe('var(--cl-font-display)');
    expect(sub?.decls.get('font-size')).toBe('var(--cl-font-size-md)');
    expect(sub?.decls.get('line-height')).toBe('var(--cl-line-height-md)');
    expect(sub?.decls.get('font-weight')).toBe('600');
    expect(sub?.decls.get('color')).toBe('var(--cl-color-text)');
    expect(sub?.decls.get('display')).toBe('flex');
    expect(sub?.decls.get('align-items')).toBe('center');
    expect(sub?.decls.get('gap')).toBe('var(--cl-space-xs)');
    expect(sub?.decls.get('margin')).toBe('var(--cl-space-md) 0 var(--cl-space-xs)');
    expect(shellRule('.cl-subheading:first-child')?.decls.get('margin-top')).toBe('0');
    const hint = shellRule('.cl-hint');
    expect(hint?.decls.get('color')).toBe('var(--cl-color-textMuted)');
    expect(hint?.decls.get('font-size')).toBe('var(--cl-font-size-sm)');
    expect(hint?.decls.get('line-height')).toBe('var(--cl-line-height-sm)');
  });

  it('sets no type on the title and sub-heading classes, their app classes, or bare headings in app CSS', () => {
    // App classes that sit next to cl-subheading on an h3 may only add layout.
    const companions = new Set(
      headings(appPanels, ['h3']).flatMap((h) => (classesOf(h.tag.attrs) ?? []).filter((c) => c !== 'cl-subheading')),
    );
    const guarded = ['cl-card-title', 'cl-section-title', 'cl-subheading', ...companions];
    const hits: string[] = [];
    for (const file of appCss) {
      for (const rule of parseRules(read(file))) {
        const typed = TYPE_PROPS.filter((p) => rule.decls.has(p));
        if (typed.length === 0) continue;
        for (const s of rule.selectors) {
          const classHit = guarded.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(s));
          const bareHeading = /(^|[\s>+~])h[1-6](?![\w-])/.test(s);
          if (classHit || bareHeading) hits.push(`${rel(file)}: ${s} { ${typed.join(', ')} }`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it('has no primary emphasis classes anywhere', () => {
    const banned = ['cl-card', 'cl-sheet-section'].map((c) => `${c}-primary`);
    const self = fileURLToPath(import.meta.url);
    const files = [
      ...walk(SKELETON_SRC, ['.ts', '.tsx', '.css']),
      ...appDirs.flatMap((src) => walk(src, ['.ts', '.tsx', '.css'])),
    ].filter((f) => f !== self);
    const found = files.filter((f) => banned.some((b) => read(f).includes(b))).map(rel);
    expect(found).toEqual([]);
  });
});
