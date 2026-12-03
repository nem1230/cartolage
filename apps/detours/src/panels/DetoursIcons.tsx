import type { ReactElement } from 'react';
import { OrnamentView, useShellStore } from '@cartolage/skeleton';
import type { ShellTheme } from '@cartolage/skeleton';
import { CATEGORY_CODE } from '../adapters/place-item';
import { categoryBadgeSvg, conflictIcons, dayHeaderIcons, travelChipIcons } from '../ornaments';
import type { CategoryName, DayNumber } from '../ornaments';

/**
 * Decorative themed icons. Each is hidden from assistive technology and never focusable, and each
 * sits beside text that carries the meaning ("N min", "Day N", "Runs past end of day", the category
 * name). The `*View` components take the Theme as a prop; the plain ones read it from the Shell store.
 */

const CLASS = 'detours-icon';

export function TravelChipIconView({ theme }: { theme: ShellTheme }): ReactElement {
  return <OrnamentView asset={{ svg: travelChipIcons[theme] }} className={`${CLASS} detours-travel-icon`} />;
}

export function TravelChipIcon(): ReactElement {
  return <TravelChipIconView theme={useShellStore((s) => s.theme)} />;
}

export function DayHeaderIconView({ day, theme }: { day: number; theme: ShellTheme }): ReactElement {
  const n = (day >= 3 ? 3 : day <= 1 ? 1 : 2) as DayNumber;
  return <OrnamentView asset={{ svg: dayHeaderIcons[theme][n] }} className={`${CLASS} detours-day-icon`} />;
}

export function DayHeaderIcon({ day }: { day: number }): ReactElement {
  return <DayHeaderIconView day={day} theme={useShellStore((s) => s.theme)} />;
}

export function ConflictIconView({ theme }: { theme: ShellTheme }): ReactElement {
  return <OrnamentView asset={{ svg: conflictIcons[theme] }} className={`${CLASS} detours-conflict-icon`} />;
}

export function ConflictIcon(): ReactElement {
  return <ConflictIconView theme={useShellStore((s) => s.theme)} />;
}

export function CategoryIconView({ category, theme }: { category: CategoryName; theme: ShellTheme }): ReactElement {
  // The badge fill is the categorical token, so it matches the swatch and the map in both Themes.
  const fill = `var(--cl-categorical-${CATEGORY_CODE[category]})`;
  return <OrnamentView asset={{ svg: categoryBadgeSvg(theme, category, fill) }} className={`${CLASS} detours-category-icon`} />;
}

export function CategoryIcon({ category }: { category: CategoryName }): ReactElement {
  return <CategoryIconView category={category} theme={useShellStore((s) => s.theme)} />;
}
