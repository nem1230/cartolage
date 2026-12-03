// Focus, target size, and styling audit (Req 6.10, 13.1 to 13.5, 19.9).
// Static scans: they read the CSS and TSX sources from disk and fail on drift. App-specific control
// lists live in each app's own a11y-audit.test.ts, built on the same helpers.
import { readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  declaredSize,
  inlineStyleKeys,
  parseRules,
  parseTags,
  stripComments,
  walk,
} from '../testing/static-scan';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const rel = (f: string): string => relative(repoRoot, f).split(sep).join('/');

const SRC_DIRS = [
  join(repoRoot, 'skeleton', 'src'),
  join(repoRoot, 'apps', 'sunblock', 'src'),
  join(repoRoot, 'apps', 'detours', 'src'),
];
const cssFiles = SRC_DIRS.flatMap((d) => walk(d, ['.css']));
const isTest = (f: string): boolean => /\.(test|property\.test)\.tsx?$/.test(f) || f.includes(`${sep}testing${sep}`);
const tsxFiles = SRC_DIRS.flatMap((d) => walk(d, ['.tsx'])).filter((f) => !isTest(f));
const tsFiles = SRC_DIRS.flatMap((d) => walk(d, ['.ts', '.tsx'])).filter((f) => !isTest(f));

const read = (f: string): string => readFileSync(f, 'utf8');
const readRepo = (p: string): string => read(join(repoRoot, p));

const rulesByFile = new Map(cssFiles.map((f) => [rel(f), parseRules(read(f))]));
const allRules = [...rulesByFile.values()].flat();

// ---------------------------------------------------------------------------------------------
// 1. Stylesheets: no aria attribute selectors, one focus ring
// ---------------------------------------------------------------------------------------------

const RING = { outline: '2px solid var(--cl-color-accent)', 'outline-offset': '2px' };

describe('a11y audit: CSS files', () => {
  it('finds the skeleton and both app stylesheets', () => {
    const files = [...rulesByFile.keys()];
    expect(files).toContain('skeleton/src/ui/shell.css');
    expect(files).toContain('apps/sunblock/src/index.css');
    expect(files).toContain('apps/detours/src/index.css');
  });

  it('has no aria-* attribute selectors in any stylesheet (Req 19.9)', () => {
    const bad: string[] = [];
    for (const f of cssFiles) {
      for (const rule of rulesByFile.get(rel(f)) ?? []) {
        for (const s of rule.selectors) if (/\[\s*aria-/i.test(s)) bad.push(`${rel(f)}: ${s}`);
      }
      // Also inside @media / @supports preludes and any stray text outside rules.
      if (/\[\s*aria-[\w-]*/i.test(stripComments(read(f)))) bad.push(`${rel(f)}: contains an [aria-...] selector`);
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('never removes the outline without a replacement ring', () => {
    const bad: string[] = [];
    for (const [file, rules] of rulesByFile) {
      for (const r of rules) {
        const outline = r.decls.get('outline');
        if (outline !== undefined && /^(none|0)\b/.test(outline)) bad.push(`${file}: ${r.selectors.join(', ')}`);
        if (r.decls.get('outline-style') === 'none') bad.push(`${file}: ${r.selectors.join(', ')}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('draws every :focus-visible ring as 2px accent with a 2px offset (Req 13.2)', () => {
    const ringRules = allRules.filter((r) => r.selectors.some((s) => s.includes(':focus-visible')));
    expect(ringRules.length).toBeGreaterThan(0);
    const bad = ringRules
      .filter((r) => r.decls.get('outline') !== RING.outline || r.decls.get('outline-offset') !== RING['outline-offset'])
      .map((r) => r.selectors.join(', '));
    expect(bad).toEqual([]);
  });

  it('has a shell-wide focus ring rule that reaches every control inside .cl-shell', () => {
    const rules = rulesByFile.get('skeleton/src/ui/shell.css') ?? [];
    const rule = rules.find((r) => r.selectors.includes('.cl-shell :focus-visible'));
    expect(rule).toBeDefined();
    expect(rule?.decls.get('outline')).toBe(RING.outline);
    expect(rule?.decls.get('outline-offset')).toBe(RING['outline-offset']);
  });

});

describe('a11y audit: app panels sit inside the shell ring', () => {
  it('renders every panel inside the .cl-shell root, with no portal that could escape it', () => {
    const shell = readRepo('skeleton/src/ui/AppShell.tsx');
    expect(shell).toMatch(/className=\{`cl-shell\b/);
    const portals = tsxFiles.filter((f) => /createPortal|DragOverlay/.test(read(f))).map(rel);
    expect(portals).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// 2. Target size (Req 13.4, 19.12): >= 24 x 24 CSS px, from the declared min-size
// ---------------------------------------------------------------------------------------------

interface Control {
  /** What the control is. */
  name: string;
  file: string;
  /** Selectors of the rules that size it; the largest declared min-size or size per axis counts. */
  selectors: string[];
  /** Block-level or `display: flex` label or input that fills its container: width needs no declaration. */
  fillsWidth?: true;
}

const CONTROLS: Control[] = [
  { name: 'shell button', file: 'skeleton/src/ui/shell.css', selectors: ['.cl-button'] },
  { name: 'card collapse button', file: 'skeleton/src/ui/shell.css', selectors: ['.cl-button', '.cl-card-toggle'] },
  { name: 'sheet handle button', file: 'skeleton/src/ui/shell.css', selectors: ['.cl-button', '.cl-sheet-handle'] },
  { name: 'theme toggle', file: 'skeleton/src/ui/shell.css', selectors: ['.cl-button', '.cl-theme-toggle'] },
  { name: 'layer chip', file: 'skeleton/src/ui/shell.css', selectors: ['.cl-chip'] },
  { name: 'weight slider', file: 'skeleton/src/ui/shell.css', selectors: ['.cl-weight-input'] },
  // Rendered as a block-level flex row, so the row spans its container.
  { name: 'layer option label', file: 'skeleton/src/ui/shell.css', selectors: ['.cl-layer-option'], fillsWidth: true },
];

describe('a11y audit: target size', () => {
  it.each(CONTROLS.map((c) => [c.name, c] as const))('%s declares at least 24 x 24 CSS px', (_name, control) => {
    const rules = rulesByFile.get(control.file) ?? [];
    const h = declaredSize(rules, control.selectors, 'height');
    const w = control.fillsWidth === true ? Number.POSITIVE_INFINITY : declaredSize(rules, control.selectors, 'width');
    expect({ selectors: control.selectors, height: h >= 24 }).toEqual({ selectors: control.selectors, height: true });
    expect({ selectors: control.selectors, width: w >= 24 }).toEqual({ selectors: control.selectors, width: true });
  });

  // Every native control a component renders must be reachable from the list above.
  const SKELETON_CONTROL_CLASS = /\bcl-(button|chip|weight-input|layer-option)\b/;

  it('gives every skeleton button, input, and select a sized control class', () => {
    const bad: string[] = [];
    let scanned = 0;
    for (const f of tsxFiles.filter((p) => rel(p).startsWith('skeleton/'))) {
      const src = read(f);
      for (const tag of parseTags(src)) {
        if (!['button', 'input', 'select', 'textarea'].includes(tag.name)) continue;
        scanned++;
        const isRadio = /type="(radio|checkbox)"/.test(tag.attrs);
        const classed = SKELETON_CONTROL_CLASS.test(tag.attrs);
        // A radio or checkbox is sized by the label that wraps it.
        const labelled = isRadio && /className="cl-layer-option"/.test(src);
        if (!classed && !labelled) bad.push(`${rel(f)}: <${tag.name}${tag.attrs.slice(0, 60).replace(/\s+/g, ' ')}`);
      }
    }
    expect(scanned).toBeGreaterThanOrEqual(6);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// 3. Inline styles (Req 6.10, 13.3)
// ---------------------------------------------------------------------------------------------

/** A key is themable when it sets a color, surface, spacing, type, shape, shadow, or layout-theme value. */
const THEMABLE_KEY =
  /color|background|margin|padding|border|font|shadow|radius|gap|outline|fill|stroke|opacity|display|flex|align|justify|list-?style|text|letter|line-?height|cursor/i;

/**
 * Inline styles that are computed geometry, with the keys each file may set.
 * Every other `style` prop or attribute in skeleton/ and apps/ fails.
 */
const INLINE_STYLE_ALLOWLIST: Record<string, { keys: string[]; why: string }> = {
  // The segment and bar fractions come from the scoring data at render time and cannot be a class.
  'apps/sunblock/src/panels/TractCard.tsx': { keys: ['width'], why: 'receipt segment and comparison bar widths (data-driven percentages)' },
  // dnd-kit hands out the drag transform and transition as computed values.
  'apps/sunblock/src/panels/ShortlistPanel.tsx': { keys: ['transform', 'transition'], why: 'dnd-kit sortable geometry' },
  'apps/detours/src/panels/ItineraryRow.tsx': { keys: ['transform', 'transition'], why: 'dnd-kit sortable geometry' },
};

describe('a11y audit: inline styles', () => {
  it('finds the allowlisted files, so the allowlist cannot go stale', () => {
    for (const [file, entry] of Object.entries(INLINE_STYLE_ALLOWLIST)) {
      const { keys } = inlineStyleKeys(readRepo(file));
      expect(keys.length, `${file} (${entry.why})`).toBeGreaterThan(0);
    }
  });

  it('sets no themable value through an inline style in skeleton or apps', () => {
    const bad: string[] = [];
    for (const f of tsFiles) {
      const path = rel(f);
      const { keys, unresolved } = inlineStyleKeys(read(f));
      const allowed = INLINE_STYLE_ALLOWLIST[path]?.keys ?? [];
      for (const k of keys) {
        if (THEMABLE_KEY.test(k)) bad.push(`${path}: themable inline style "${k}"`);
        else if (!allowed.includes(k)) bad.push(`${path}: inline style "${k}" is not on the geometry allowlist`);
      }
      for (const u of unresolved) bad.push(`${path}: cannot read inline style ${u}`);
    }
    expect(bad).toEqual([]);
  });

  // Imperative style writes: only computed-geometry custom properties, named here per file.
  const STYLE_WRITE_ALLOWLIST: Record<string, { props: string[]; why: string }> = {
    // The tooltip position is a viewport-clamped pixel value; the class reads it with var().
    'skeleton/src/ui/Tooltip.tsx': { props: ['--cl-tooltip-x', '--cl-tooltip-y'], why: 'computed tooltip position' },
  };

  it('writes element styles from components only for allowlisted geometry custom properties', () => {
    const bad: string[] = [];
    for (const f of tsxFiles) {
      const path = rel(f);
      const src = read(f);
      for (const m of src.matchAll(/\.style\.setProperty\(\s*['"]([^'"]+)['"]/g)) {
        if (!(STYLE_WRITE_ALLOWLIST[path]?.props ?? []).includes(m[1] ?? '')) bad.push(`${path}: setProperty(${m[1]})`);
      }
      if (/\.style\.cssText|\.style\.\w+\s*=[^=]/.test(src)) bad.push(`${path}: assigns an element style property`);
    }
    expect(bad).toEqual([]);
  });

  describe('scanner self-check', () => {
    it('flags themable keys, resolves identifiers, and reads static markup', () => {
      expect(inlineStyleKeys('<p style={{ color: c, gap: 4 }} />').keys).toEqual(['color', 'gap']);
      expect(inlineStyleKeys('const s = { transform: t, transition }; <li style={s} />').keys).toEqual(['transform']);
      expect(inlineStyleKeys('<svg style="fill: red" />').keys).toEqual(['fill']);
      expect(inlineStyleKeys('<li style={missing} />').unresolved).toEqual(['style={missing}']);
      expect(THEMABLE_KEY.test('width')).toBe(false);
      expect(THEMABLE_KEY.test('transform')).toBe(false);
      expect(THEMABLE_KEY.test('backgroundColor')).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// 4. Keyboard operability (Req 13.1)
// ---------------------------------------------------------------------------------------------

const NATIVE_INTERACTIVE = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary', 'option', 'label', 'form']);
const WIDGET_ROLES = /role=["'{`]*(button|switch|checkbox|link|tab|menuitem|radio|option|slider)/;

/**
 * Elements that take `onClick` without being a native control. The click handler is a pointer
 * convenience on an element whose keyboard path lives on its widget container.
 */
const CLICK_ALLOWLIST: Array<{ file: string; tag: string; container: RegExp[]; why: string }> = [
  {
    file: 'skeleton/src/ui/RankedList.tsx',
    tag: 'li',
    // role="option" inside role="listbox": the listbox `ul` is the one tab stop (tabIndex 0),
    // handles arrow keys, Home, End, Enter, and Space through onKeyDown, and tracks the active option.
    container: [/role="listbox"/, /tabIndex=\{0\}/, /onKeyDown=\{onKeyDown\}/],
    why: 'listbox option; keyboard selection is handled by the listbox container',
  },
];

describe('a11y audit: keyboard operability', () => {
  /** Scans every TSX file; returns violations and the allowlist entries that were exercised. */
  function scanClicks(): { bad: string[]; used: Set<string> } {
    const bad: string[] = [];
    const used = new Set<string>();
    for (const f of tsxFiles) {
      const path = rel(f);
      const src = read(f);
      for (const tag of parseTags(src)) {
        if (!/\bonClick=/.test(tag.attrs) || NATIVE_INTERACTIVE.has(tag.name)) continue;
        const allow = CLICK_ALLOWLIST.find((a) => a.file === path && a.tag === tag.name);
        if (allow !== undefined) {
          used.add(`${allow.file}:${allow.tag}`);
          for (const needle of allow.container) expect(src, `${path}: ${allow.why}`).toMatch(needle);
          expect(tag.attrs, `${path}: ${allow.why}`).toMatch(WIDGET_ROLES);
          continue;
        }
        const keyboardReady = WIDGET_ROLES.test(tag.attrs) && /\btabIndex=/.test(tag.attrs) && /\bonKeyDown=/.test(tag.attrs);
        if (!keyboardReady) bad.push(`${path}: <${tag.name}> has onClick without a native control or role + tabIndex + onKeyDown`);
      }
    }
    return { bad, used };
  }

  it('puts onClick only on native controls, or on elements with a role, tabIndex, and key handler', () => {
    expect(scanClicks().bad).toEqual([]);
  });

  it('keeps every allowlist entry in use', () => {
    const { used } = scanClicks();
    for (const a of CLICK_ALLOWLIST) expect(used.has(`${a.file}:${a.tag}`), `${a.file} <${a.tag}>`).toBe(true);
  });

  it('gives every non-native element with a widget role a tabIndex and a key handler', () => {
    const bad: string[] = [];
    for (const f of tsxFiles) {
      for (const tag of parseTags(read(f))) {
        if (NATIVE_INTERACTIVE.has(tag.name)) continue;
        // `option` is covered by the allowlist above; the other widget roles must be focusable themselves.
        const role = /role=["'{`]*(button|switch|checkbox|link|tab|menuitem|radio|slider)\b/.exec(tag.attrs);
        if (role === null) continue;
        if (!/\btabIndex=/.test(tag.attrs) || !/\bonKeyDown=/.test(tag.attrs)) {
          bad.push(`${rel(f)}: <${tag.name} role="${role[1]}"> needs tabIndex and onKeyDown`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  describe('scanner self-check', () => {
    it('reads attributes across arrow functions and flags a bare clickable div', () => {
      const tags = parseTags('<div onClick={() => go(a > b)} className="x">t</div><button onClick={f}>b</button>');
      expect(tags.map((t) => t.name)).toEqual(['div', 'button']);
      expect(/\bonClick=/.test(tags[0]?.attrs ?? '')).toBe(true);
      expect(WIDGET_ROLES.test(tags[0]?.attrs ?? '')).toBe(false);
    });
  });
});
