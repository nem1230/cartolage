import type { ReactElement } from 'react';
import { OrnamentView, useShellStore } from '@cartolage/skeleton';
import type { ShellTheme } from '@cartolage/skeleton';
import { recommendationIconFor } from '../ornaments';
import type { RecommendationResult } from '../recommendation/recommend';
import { recommendationLabel } from './recommendation-label';

export interface RecommendationBadgeViewProps {
  type: RecommendationResult | null | undefined;
  theme: ShellTheme;
}

/**
 * Large label plus the active Theme's decorative icon. The text label is the carrier of meaning;
 * the icon is hidden from assistive technology.
 */
export function RecommendationBadgeView({ type, theme }: RecommendationBadgeViewProps): ReactElement {
  const label = recommendationLabel(type);
  return (
    <p className="sb-rec-badge">
      <OrnamentView
        asset={{ svg: recommendationIconFor(theme, label) }}
        className="sb-icon sb-rec-badge-icon"
      />
      <strong className="sb-rec-badge-label">{label}</strong>
    </p>
  );
}

export interface RecommendationBadgeProps {
  type: RecommendationResult | null | undefined;
}

/** Follows the Shell's Theme, so the icon swaps on a Theme switch without a reload. */
export function RecommendationBadge({ type }: RecommendationBadgeProps): ReactElement {
  const theme = useShellStore((s) => s.theme);
  return <RecommendationBadgeView type={type} theme={theme} />;
}
