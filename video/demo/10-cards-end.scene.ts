import {
  beat,
  cardUrl,
  DETOURS_URL,
  displayUrl,
  licenseName,
  repoPath,
  sceneEnd,
  sceneStart,
  SUNBLOCK_URL,
  test,
} from './helpers';

test('10 cards: end', async ({ page }) => {
  await page.goto(
    cardUrl('end', {
      repo: repoPath(),
      sunblock: displayUrl(SUNBLOCK_URL),
      detours: displayUrl(DETOURS_URL),
      license: licenseName(),
    }),
  );
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await sceneStart(page);
  // 5 s on screen: 3.5 s here plus the 1.5 s end hold.
  await beat(3500);
  await sceneEnd();
});
