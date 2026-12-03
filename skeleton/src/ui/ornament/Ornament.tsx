import { createContext, useContext } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { useShellStore } from '../store';
import { resolveOrnaments } from './resolve';
import type { OrnamentAsset, OrnamentRole, OrnamentSets } from './types';

/** Carries the app's ornament overrides to every `Ornament` below it. */
const OrnamentOverrideContext = createContext<Partial<OrnamentSets> | undefined>(undefined);

export interface OrnamentProviderProps {
  ornaments?: Partial<OrnamentSets>;
  children?: ReactNode;
}

export function OrnamentProvider({ ornaments, children }: OrnamentProviderProps): ReactElement {
  return <OrnamentOverrideContext.Provider value={ornaments}>{children}</OrnamentOverrideContext.Provider>;
}

/** Adds `aria-hidden="true"` and `focusable="false"` to the root `<svg>` tag. */
export function decorateSvg(svg: string): string {
  return svg.replace(/^\s*<svg\b([^>]*)>/i, (_match, attrs: string) => {
    const cleaned = attrs.replace(/\s(?:aria-hidden|focusable|tabindex)\s*=\s*("[^"]*"|'[^']*')/gi, '');
    return `<svg${cleaned} aria-hidden="true" focusable="false">`;
  });
}

export interface OrnamentViewProps {
  asset: OrnamentAsset;
  role?: OrnamentRole;
  className?: string;
}

/** Renders one asset as a decorative element: hidden from assistive tech, never focusable. */
export function OrnamentView({ asset, role, className }: OrnamentViewProps): ReactElement {
  const classes = className === undefined || className === '' ? 'cl-ornament' : `cl-ornament ${className}`;
  return (
    <span
      className={classes}
      aria-hidden="true"
      data-ornament-role={role}
      dangerouslySetInnerHTML={{ __html: decorateSvg(asset.svg) }}
    />
  );
}

export interface OrnamentProps {
  role: OrnamentRole;
  className?: string;
}

/** Decorative themed SVG for `role`, using the current theme and any app override. */
export function Ornament({ role, className }: OrnamentProps): ReactElement {
  const theme = useShellStore((s) => s.theme);
  const override = useContext(OrnamentOverrideContext);
  const asset = resolveOrnaments(theme, override)[role];
  return <OrnamentView asset={asset} role={role} className={className} />;
}
