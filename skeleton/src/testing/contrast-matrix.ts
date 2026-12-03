/**
 * Reusable WCAG contrast checks over a light + night token set.
 *
 * `assertContrastMatrix(tokens, label)` is used by the skeleton default tokens and by each app's
 * merged tokens. It has no test-framework dependency: it throws an `Error` listing every failing pair.
 */
import { contrastRatio } from '../ui/contrast';
import type { ColorRole, DesignTokens } from '../ui/tokens';

export type ContrastTheme = 'light' | 'night';

/** Both Themes' tokens for one token set (skeleton default, or one app's merged tokens). */
export interface ThemedTokens {
  light: DesignTokens;
  night: DesignTokens;
}

export const CONTRAST_THEMES: readonly ContrastTheme[] = ['light', 'night'];

/** Minimum ratio for text and for the accent as text. */
export const TEXT_CONTRAST_MIN = 4.5;
/** Minimum ratio for the accent as a focus indicator (non-text graphic). */
export const FOCUS_CONTRAST_MIN = 3;

export type ContrastKind = 'text' | 'focus' | 'notice';

export interface ContrastCase {
  theme: ContrastTheme;
  /** Token set label, e.g. `skeleton default`. */
  label: string;
  kind: ContrastKind;
  fgName: ColorRole;
  bgName: ColorRole;
  fg: string;
  bg: string;
  threshold: number;
}

const TEXT_FOREGROUNDS: readonly ColorRole[] = ['text', 'textMuted', 'accent'];
const BACKGROUNDS: readonly ColorRole[] = ['surface', 'bg'];

/**
 * Every pair checked for one token set: {text, textMuted, accent} x {surface, bg} at 4.5, accent as
 * focus x {surface, bg} at 3, and noticeText on notice at 4.5. That is 9 cases per Theme.
 */
export function contrastCases(tokens: ThemedTokens, label: string): ContrastCase[] {
  const out: ContrastCase[] = [];
  for (const theme of CONTRAST_THEMES) {
    const color = tokens[theme].color;
    const make = (
      kind: ContrastKind,
      fgName: ColorRole,
      bgName: ColorRole,
      threshold: number,
    ): ContrastCase => ({
      theme,
      label,
      kind,
      fgName,
      bgName,
      fg: color[fgName],
      bg: color[bgName],
      threshold,
    });
    for (const fgName of TEXT_FOREGROUNDS) {
      for (const bgName of BACKGROUNDS) out.push(make('text', fgName, bgName, TEXT_CONTRAST_MIN));
    }
    for (const bgName of BACKGROUNDS) out.push(make('focus', 'accent', bgName, FOCUS_CONTRAST_MIN));
    out.push(make('notice', 'noticeText', 'notice', TEXT_CONTRAST_MIN));
  }
  return out;
}

/** Contrast ratio of one case. */
export function ratioOf(c: Pick<ContrastCase, 'fg' | 'bg'>): number {
  return contrastRatio(c.fg, c.bg);
}

/** Failure message naming the Theme, token set, both token names, and the ratio. */
export function formatContrastFailure(c: ContrastCase, ratio: number): string {
  const what = c.kind === 'focus' ? 'accent (focus)' : c.fgName;
  return (
    `[${c.theme}] token set "${c.label}": ${what} (${c.fg}) on ${c.bgName} (${c.bg}) ` +
    `has contrast ${ratio.toFixed(2)}:1, needs at least ${c.threshold}:1`
  );
}

/** Messages for every failing pair; empty when the set passes. */
export function contrastFailures(tokens: ThemedTokens, label: string): string[] {
  const failures: string[] = [];
  for (const c of contrastCases(tokens, label)) {
    const ratio = ratioOf(c);
    if (ratio < c.threshold) failures.push(formatContrastFailure(c, ratio));
  }
  return failures;
}

/** Throws one `Error` listing every failing pair. Fix the token, not the test. */
export function assertContrastMatrix(tokens: ThemedTokens, label: string): void {
  const failures = contrastFailures(tokens, label);
  if (failures.length > 0) {
    throw new Error(`Contrast check failed for ${failures.length} pair(s):\n${failures.join('\n')}`);
  }
}

/** Fraction-weighted blend of `fg` at `alpha` over opaque `base`, as `#rrggbb`. Both inputs are hex. */
export function compositeOver(fg: string, alpha: number, base: string): string {
  const parse = (hex: string): [number, number, number] => {
    let h = hex.trim().replace(/^#/, '');
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  };
  const f = parse(fg);
  const b = parse(base);
  const channel = (i: 0 | 1 | 2): string =>
    Math.round(f[i] * alpha + b[i] * (1 - alpha))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}
