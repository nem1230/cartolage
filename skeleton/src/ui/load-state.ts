import type { AreaQuery } from '../area/index';

/** Shell load status, generic over the result list type. */
export type ShellLoadState<R> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; results: readonly R[] };

/**
 * Results the shell should show. While a reload is in flight the last successful
 * results stay visible. Before any success (or after an error with none) it is empty.
 */
export function visibleResults<R>(
  load: ShellLoadState<R>,
  lastReady: readonly R[] | null,
): readonly R[] {
  if (load.status === 'ready') return load.results;
  return lastReady ?? [];
}

/**
 * Area the controls should display. After a failed reload the control keeps showing
 * the last area that loaded; otherwise it shows the requested area.
 */
export function controlsArea<R>(
  load: ShellLoadState<R>,
  requested: AreaQuery,
  lastLoaded: AreaQuery | null,
): AreaQuery {
  if (load.status === 'error' && lastLoaded !== null) return lastLoaded;
  return requested;
}
