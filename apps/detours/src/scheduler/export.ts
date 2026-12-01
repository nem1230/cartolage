import { exportJson } from '@cartolage/skeleton';
import type { Collection, DataMode } from '@cartolage/skeleton';
import type { Category, PlaceItem } from '../adapters/place-item';
import { scheduleDay } from './itinerary-state';

export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
export const TRIPADVISOR_ATTRIBUTIONS = ['Powered by Tripadvisor', 'Data from Tripadvisor (Terra)'] as const;

interface ScheduleFields {
  startTime: string;
  endTime: string;
  travelMinFromPrevious: number;
  conflict: boolean;
}

interface LiveExportStop extends ScheduleFields {
  category: Category;
}

interface DemoExportStop extends LiveExportStop {
  name: string;
  demo_data: true;
}

function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Builds the Export_File JSON string. Stops are mapped through fixed field lists (never
 * spread). Live mode carries only the location id, category, and schedule fields.
 */
export function buildExportFile(
  c: Collection<PlaceItem>,
  days: 1 | 2 | 3,
  dataMode: DataMode,
  attributions: string[],
): string {
  const shown = c.buckets.slice(0, days);
  const items: Record<string, LiveExportStop | DemoExportStop> = {};
  const buckets = shown.map((b) => {
    const times = scheduleDay(c, b.id);
    const itemIds: string[] = [];
    b.itemIds.forEach((id, i) => {
      const place = c.items[id];
      const t = times[i];
      if (place === undefined || t === undefined) return;
      const schedule: ScheduleFields = {
        startTime: formatTime(t.startMin),
        endTime: formatTime(t.endMin),
        travelMinFromPrevious: t.travelMinFromPrevious,
        conflict: t.conflict,
      };
      items[id] =
        dataMode === 'demo'
          ? {
              name: place.name,
              category: place.category,
              ...schedule,
              demo_data: true,
            }
          : { category: place.category, ...schedule };
      itemIds.push(id);
    });
    return { id: b.id, label: b.label, itemIds };
  });

  const extra: readonly string[] = dataMode === 'live' ? TRIPADVISOR_ATTRIBUTIONS : [OSM_ATTRIBUTION];
  const all = [...attributions];
  for (const a of extra) if (!all.includes(a)) all.push(a);

  return exportJson({ buckets, items }, { attributions: all });
}
