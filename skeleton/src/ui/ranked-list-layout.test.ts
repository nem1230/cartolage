import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const UI_DIR = dirname(fileURLToPath(import.meta.url));
const rankedListSource = readFileSync(join(UI_DIR, 'RankedList.tsx'), 'utf8');
const shellCss = readFileSync(join(UI_DIR, 'shell.css'), 'utf8');

/** Returns the body of the first at-rule that starts with `header`, matching nested braces. */
function atRuleBody(css: string, header: string): string {
  const start = css.indexOf(header);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return '';
}

// Preservation block, observed on the unchanged list. Validates: Requirements 3.10, 3.11, 3.12, 3.13
describe('ranked list preservation', () => {
  it('keeps the listbox semantics and focus handling (3.10)', () => {
    expect(rankedListSource).toContain('role="listbox"');
    expect(rankedListSource).toContain('tabIndex={0}');
    expect(rankedListSource).toContain('aria-activedescendant');
    expect(rankedListSource).toContain('onFocus=');
    expect(rankedListSource).toContain('onBlur=');
    expect(rankedListSource).toContain('onMouseLeave=');
  });

  it('keeps the keyboard keys in onKeyDown (3.10)', () => {
    expect(rankedListSource).toContain('onKeyDown');
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter']) {
      expect(rankedListSource).toContain(`case '${key}':`);
    }
    // Space is the key value ' '.
    expect(rankedListSource).toContain("case ' ':");
  });

  it('calls onSelect at exactly two sites: the Enter/Space branch and the row click (3.12)', () => {
    const calls = rankedListSource.match(/onSelect\(/g) ?? [];
    expect(calls).toHaveLength(2);
    expect(rankedListSource).toMatch(/case 'Enter':\s*case ' ':[\s\S]*?onSelect\(active\.id\)/);
    expect(rankedListSource).toMatch(/onClick=\{\([^)]*\) => \{[\s\S]*?onSelect\(it\.id\)/);
  });

  it('keys rows by item id (3.11)', () => {
    expect(rankedListSource).toContain('key={it.id}');
  });

  it('keeps instant scrolling under reduced motion in shell.css (3.13)', () => {
    const body = atRuleBody(shellCss, '@media (prefers-reduced-motion: reduce)');
    expect(body).not.toBe('');
    expect(body).toContain('scroll-behavior: auto !important');
  });
});

/** Removes line and block comments so words in comments do not count as calls. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** Returns the text from `open` (an opening bracket) through its matching closer. */
function matchingSpan(source: string, open: number): string {
  const pairs: Record<string, string> = { '(': ')', '{': '}', '[': ']' };
  const stack: string[] = [];
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i] as string;
    if (ch in pairs) stack.push(pairs[ch] as string);
    else if (ch === ')' || ch === '}' || ch === ']') {
      if (stack.pop() !== ch) return '';
      if (stack.length === 0) return source.slice(open, i + 1);
    }
  }
  return '';
}

/** Every `useEffect( ... )` call, from `(` to its matching `)`. */
function useEffectCalls(source: string): string[] {
  const calls: string[] = [];
  const re = /\buseEffect\s*\(/g;
  for (let m = re.exec(source); m !== null; m = re.exec(source)) {
    calls.push(matchingSpan(source, m.index + m[0].length - 1));
  }
  return calls;
}

// Fix block, written before the fix. Validates: Requirements 1.8, 1.9, 2.8, 2.9, 3.10, 3.12
describe('ranked list height bound and scroll into view', () => {
  it('bounds .cl-ranked-list to about 40vh and scrolls inside it (1.9, 2.9)', () => {
    const match = /^\.cl-ranked-list\s*\{([^}]*)\}/m.exec(shellCss);
    expect(match).not.toBeNull();
    const block = match?.[1] ?? '';
    expect(block).toMatch(/max-height\s*:[^;]*40vh/);
    expect(block).toMatch(/overflow-y\s*:\s*auto/);
  });

  it('imports the scroll helper from ./scroll-into-view (1.8)', () => {
    expect(rankedListSource).toMatch(/from\s+['"]\.\/scroll-into-view(?:\.ts)?['"]/);
  });

  it('calls scrollIntoViewIfPresent( (1.8)', () => {
    expect(stripComments(rankedListSource)).toContain('scrollIntoViewIfPresent(');
  });

  it('runs one effect with the dependency list exactly [selectedId] (1.8)', () => {
    const calls = useEffectCalls(stripComments(rankedListSource));
    const scrollCalls = calls.filter((c) => c.includes('scrollIntoViewIfPresent('));
    expect(scrollCalls).toHaveLength(1);
    const call = scrollCalls[0] ?? '';
    const deps = /,\s*\[([^\]]*)\]\s*,?\s*\)$/.exec(call);
    expect(deps).not.toBeNull();
    expect((deps?.[1] ?? '').trim()).toBe('selectedId');
  });

  it('keeps focus, selection, hover and active-index calls out of the effect (3.10, 3.12)', () => {
    const calls = useEffectCalls(stripComments(rankedListSource));
    const call = calls.find((c) => c.includes('scrollIntoViewIfPresent(')) ?? '';
    expect(call).not.toBe('');
    const bodyStart = call.indexOf('{', call.indexOf('=>'));
    const body = bodyStart >= 0 ? matchingSpan(call, bodyStart) : '';
    expect(body).not.toBe('');
    for (const forbidden of ['.focus(', 'onSelect(', 'onHover(', 'setActiveIndex(']) {
      expect(body).not.toContain(forbidden);
    }
  });
});
