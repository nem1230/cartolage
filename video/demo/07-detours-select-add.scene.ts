import type { Page } from '@playwright/test';
import {
  mapFocusPoint,
  openDetours,
  rankedOptions,
  sceneEnd,
  sceneStart,
  settleMap,
  showClick,
  showClickAt,
  showHover,
  test,
  wheelZoom,
} from './helpers';

function addToDay1(page: Page, row: number) {
  return rankedOptions(page).nth(row).getByRole('button', { name: /^Add .* to Day 1$/ });
}

test('07 Detours: select a place and add to Day 1', async ({ page }) => {
  await openDetours(page);
  await sceneStart(page);

  // Top place from the list (the camera centers on it). Zoom in around it so nearby pins separate,
  // then click it on the map.
  await showClick(rankedOptions(page).first());
  await settleMap(page);
  const focus = await mapFocusPoint(page);
  await wheelZoom(page, focus, 3, -120, 500);
  await settleMap(page, 700);
  await showClickAt(page, focus, 900);

  const details = page.getByRole('region', { name: 'Place details' }).first();
  await showHover(details, 1800);

  // Two places into Day 1.
  const first = addToDay1(page, 0);
  const second = addToDay1(page, 1);
  await showClick(first, 700);
  await showClick(second, 700);

  const day1 = page.getByRole('region', { name: 'Itinerary' }).getByRole('region', { name: 'Day 1', exact: true });
  await showHover(day1, 1800);
  await sceneEnd();
});
