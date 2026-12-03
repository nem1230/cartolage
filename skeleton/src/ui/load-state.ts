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
 * Banner text declared by the adapters: the `dataLabel` of the first result whose mode is `mode`
 * (the mode the shell shows). `undefined` when none declares one, so the banner keeps its default.
 */
export function dataLabelFor(
  results: readonly { dataMode: 'live' | 'demo'; dataLabel?: string }[],
  mode: 'live' | 'demo',
): string | undefined {
  return results.find((r) => r.dataMode === mode && r.dataLabel !== undefined)?.dataLabel;
}
/** Which status the ranked list area shows. */
export type LoadStatusKind = 'initial-loading' | 'reloading' | 'error' | 'empty' | 'ready';

/**
 * Status to show for a load. A skeleton only appears before any load has succeeded;
 * later loads keep the list and show status text.
 */
export function loadStatusKind<R>(
  load: ShellLoadState<R>,
  lastReady: readonly R[] | null,
  isEmpty: boolean,
): LoadStatusKind {
  if (load.status === 'loading') return lastReady === null ? 'initial-loading' : 'reloading';
  if (load.status === 'error') return 'error';
  return isEmpty ? 'empty' : 'ready';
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
