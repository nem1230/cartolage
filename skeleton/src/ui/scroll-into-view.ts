/** Options accepted by `Element.scrollIntoView`, limited to what is used here. */
export interface ScrollOptionsLike {
  block: 'nearest';
  behavior: 'auto' | 'smooth';
}

/** Anything that may be scrolled into view, such as an `HTMLElement`. */
export interface ScrollableLike {
  scrollIntoView?: unknown;
}

/** Anything that may answer media queries, such as `window`. */
export interface MediaHostLike {
  matchMedia?: unknown;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Least-movement scroll options; instant when the user prefers reduced motion. */
export function scrollOptionsFor(reducedMotion: boolean): ScrollOptionsLike {
  return { block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' };
}

/** True when the host reports reduced motion, or when it cannot answer (safe default). */
export function prefersReducedMotion(host: MediaHostLike | null | undefined): boolean {
  if (host === null || host === undefined || typeof host.matchMedia !== 'function') return true;
  const result = (host.matchMedia as (query: string) => { matches: boolean })(REDUCED_MOTION_QUERY);
  return result.matches;
}

/** Scrolls `el` into view once. Returns false, touching nothing else, when it cannot. */
export function scrollIntoViewIfPresent(
  el: ScrollableLike | null | undefined,
  reducedMotion: boolean,
): boolean {
  if (el === null || el === undefined || typeof el.scrollIntoView !== 'function') return false;
  (el.scrollIntoView as (options: ScrollOptionsLike) => void).call(el, scrollOptionsFor(reducedMotion));
  return true;
}
