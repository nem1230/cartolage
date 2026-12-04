import {
  beat,
  mapFocusPoint,
  openDetours,
  rankedOptions,
  sceneEnd,
  sceneStart,
  scrollSlowly,
  showClick,
  showHover,
  showKey,
  test,
  wheelZoom,
} from './helpers';

test('09 Detours: keyboard reorder and the 3 mi area', async ({ page }) => {
  await openDetours(page);
  await sceneStart(page);

  const itinerary = page.getByRole('region', { name: 'Itinerary' });
  const day1 = itinerary.getByRole('region', { name: 'Day 1', exact: true });
  await showClick(itinerary.getByRole('button', { name: 'Auto-plan' }), 300);
  await day1.getByRole('listitem').nth(1).waitFor();
  await beat(800);

  // Keyboard reorder: focus the first stop's drag handle, Space to lift, ArrowDown, Space to drop.
  const grip = day1.getByRole('button', { name: /^Reorder / }).first();
  await showHover(grip, 600);
  await grip.focus();
  await beat(600);
  await showKey(grip, 'Space', 900);
  await showKey(grip, 'ArrowDown', 900);
  await showKey(grip, 'Space', 1200);

  // The radius stays at 3 mi. Above 3 mi Detours uses demo data, and 3 is the slider's minimum, so
  // there is no other live value to move to. Show the control, then zoom out to the whole circle.
  await showHover(page.getByRole('slider', { name: /^Search radius/ }), 1200);
  await wheelZoom(page, await mapFocusPoint(page), 2, 160, 600);
  await beat(800);
  await showHover(rankedOptions(page).first(), 1000);
  await scrollSlowly(rankedOptions(page).first(), 300, 1500);
  await beat(800);
  await sceneEnd();
});
