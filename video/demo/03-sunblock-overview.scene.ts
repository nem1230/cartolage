import {
  beat,
  drag,
  mapFocusPoint,
  moveCursor,
  openSunblock,
  sceneEnd,
  sceneStart,
  showHover,
  test,
  wheelZoom,
} from './helpers';

test('03 Sunblock: overview', async ({ page }) => {
  await openSunblock(page);
  await sceneStart(page);

  // The priority choropleth and its legend.
  await showHover(page.getByRole('region', { name: 'Priority score' }), 1500);

  // A couple of tracts: the tooltip names each one and its score.
  await moveCursor(page, { x: 700, y: 390 });
  await beat(1300);
  await moveCursor(page, { x: 640, y: 250 });
  await beat(1300);

  // Slow pan to bring the city out from under the cards, then zoom out to show all of it.
  await drag(page, { x: 640, y: 420 }, { x: 800, y: 440 }, 2200);
  await beat(600);
  await wheelZoom(page, await mapFocusPoint(page), 3, 100, 800);

  await moveCursor(page, { x: 1180, y: 640 }, 900);
  await beat(2500);
  await sceneEnd();
});
