import {
  beat,
  moveCursor,
  openDetours,
  rankedOptions,
  sceneEnd,
  sceneStart,
  scrollSlowly,
  showHover,
  test,
} from './helpers';

test('06 Detours: overview', async ({ page }) => {
  await openDetours(page);
  await sceneStart(page);

  // Live or demo: the banner says which ratings are on screen.
  const banner = page.getByRole('status').filter({ hasText: /^(Live data|Demo data|Tripadvisor data is only)/ });
  await showHover(banner, 1800);

  // The radius circle around Phoenix and the pins inside it.
  await moveCursor(page, { x: 1000, y: 200 }, 900);
  await beat(1000);

  // The ranked list. Hovering a row lights up its pin on the map.
  for (let i = 0; i < 4; i++) await showHover(rankedOptions(page).nth(i), 1000);
  await scrollSlowly(rankedOptions(page).first(), 300, 2500);
  await beat(2500);
  await sceneEnd();
});
