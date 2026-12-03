/**
 * WCAG 2.2 contrast helpers for sRGB hex colors.
 * Accepted forms: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`. Alpha is ignored
 * (callers composite translucent colors first).
 */

type Rgb = readonly [number, number, number];

const HEX_RE = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function parseHex(color: string): Rgb {
  const trimmed = color.trim();
  if (!HEX_RE.test(trimmed)) {
    throw new RangeError(`Unsupported color "${color}": expected a hex color like #rrggbb`);
  }
  let h = trimmed.slice(1);
  if (h.length === 3 || h.length === 4) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function linearize(channel8: number): number {
  const c = channel8 / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Relative luminance per WCAG 2.2 (0 = black, 1 = white). */
function relativeLuminance(color: string): number {
  const [r, g, b] = parseHex(color);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * WCAG 2.2 contrast ratio of two sRGB hex colors, in [1, 21].
 * Symmetric in its arguments. Throws `RangeError` for non-hex input.
 */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Returns the candidate with the highest contrast against `bg`.
 * Ties keep the earliest candidate. Throws `RangeError` when `candidates` is empty.
 */
export function readableTextColor(bg: string, candidates: readonly string[]): string {
  if (candidates.length === 0) {
    throw new RangeError('readableTextColor requires at least one candidate color');
  }
  let best = candidates[0] as string;
  let bestRatio = contrastRatio(bg, best);
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i] as string;
    const ratio = contrastRatio(bg, candidate);
    if (ratio > bestRatio) {
      best = candidate;
      bestRatio = ratio;
    }
  }
  return best;
}
