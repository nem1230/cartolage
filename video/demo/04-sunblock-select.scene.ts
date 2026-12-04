import {
  beat,
  openSunblock,
  rankedOptions,
  sceneEnd,
  sceneStart,
  scrollSlowly,
  selectThenClickOnMap,
  showClick,
  showHover,
  test,
} from './helpers';

test('04 Sunblock: select a tract', async ({ page }) => {
  await openSunblock(page);
  await sceneStart(page);

  // Top-ranked tract from the list (the camera fits it), then the same tract on the map.
  await selectThenClickOnMap(rankedOptions(page).first());

  // Back to the top of the panel: recommendation badge, reason, and score receipt.
  const panels = page.getByRole('complementary', { name: 'Controls and results' });
  await scrollSlowly(panels, -4000, 1200);
  await beat(500);
  const receipt = page.getByRole('region', { name: 'Score receipt' });
  await showHover(receipt, 2200);

  // Down through the comparison with the city average.
  await scrollSlowly(receipt, 420, 3200);
  await beat(1500);

  // The skeleton's "Why ranked" table: raw, normalized, weight, and points for every factor.
  await showClick(page.getByRole('button', { name: 'Toggle Why ranked' }), 900);
  await showHover(page.getByRole('region', { name: /^Why .* ranked \d+$/ }), 2500);

  await sceneEnd();
});
