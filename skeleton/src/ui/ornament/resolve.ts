import type { ShellTheme } from '../store';
import { defaultOrnaments } from './defaults';
import { ORNAMENT_ROLES } from './types';
import type { OrnamentAsset, OrnamentSets, ResolvedOrnamentSet } from './types';

/** True for a non-empty `<svg>` string with no script element and no inline event handler. */
export function isUsableSvg(svg: unknown): svg is string {
  if (typeof svg !== 'string') return false;
  const trimmed = svg.trim();
  if (!/^<svg[\s>]/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) return false;
  if (/<script[\s>]/i.test(trimmed)) return false;
  if (/\son[a-z]+\s*=/i.test(trimmed)) return false;
  return true;
}

function isUsableAsset(asset: OrnamentAsset | undefined): asset is OrnamentAsset {
  return asset !== undefined && isUsableSvg(asset.svg);
}

/**
 * Picks one asset per role for `theme`. An app entry wins for the roles it supplies;
 * every other role (and any unusable app entry) uses the skeleton default.
 */
export function resolveOrnaments(
  theme: ShellTheme,
  override?: Partial<OrnamentSets>,
): ResolvedOrnamentSet {
  const defaults = defaultOrnaments[theme];
  const custom = override?.[theme];
  const out = {} as ResolvedOrnamentSet;
  for (const role of ORNAMENT_ROLES) {
    const candidate = custom?.[role];
    out[role] = isUsableAsset(candidate) ? candidate : defaults[role];
  }
  return out;
}
