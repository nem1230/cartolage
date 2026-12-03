import type { ReactElement } from 'react';
import { OrnamentView, useShellStore } from '@cartolage/skeleton';
import type { ShellTheme } from '@cartolage/skeleton';
import { phaseIcons } from '../ornaments';
import type { PhaseNumber } from '../ornaments';

export interface PhaseIconViewProps {
  phase: PhaseNumber;
  theme: ShellTheme;
}

/** Decorative phase icon. The "Phase N" text next to it carries the meaning. */
export function PhaseIconView({ phase, theme }: PhaseIconViewProps): ReactElement {
  return <OrnamentView asset={{ svg: phaseIcons[theme][phase] }} className="sb-icon sb-phase-icon" />;
}

export function PhaseIcon({ phase }: { phase: PhaseNumber }): ReactElement {
  const theme = useShellStore((s) => s.theme);
  return <PhaseIconView phase={phase} theme={theme} />;
}
