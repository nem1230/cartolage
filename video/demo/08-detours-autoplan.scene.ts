import { beat, moveCursor, openDetours, sceneEnd, sceneStart, showClick, showHover, test } from './helpers';

test('08 Detours: Auto-plan', async ({ page }) => {
  await openDetours(page);
  await sceneStart(page);

  const itinerary = page.getByRole('region', { name: 'Itinerary' });
  const day = (n: number) => itinerary.getByRole('region', { name: `Day ${n}`, exact: true });

  // Three days, then Auto-plan: pins drop on the map and the days fill.
  await showClick(itinerary.getByRole('radio', { name: '3' }), 900);
  await showClick(itinerary.getByRole('button', { name: 'Auto-plan' }), 300);
  await day(1).getByRole('listitem').first().waitFor();
  await moveCursor(page, { x: 1000, y: 380 }, 800);
  await beat(2000);

  // Through the schedule, day by day: estimated times, travel chips, conflict flags.
  for (const n of [1, 2, 3]) {
    const stops = day(n).getByRole('listitem');
    await showHover(stops.first(), 1000);
    if ((await stops.count()) > 1) await showHover(stops.nth(1), 800);
  }
  await beat(500);
  await sceneEnd();
});
