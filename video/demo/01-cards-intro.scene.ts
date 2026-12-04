import { beat, cardUrl, sceneEnd, sceneStart, test } from './helpers';

test('01 cards: intro', async ({ page }) => {
  await page.goto(cardUrl('intro'));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await sceneStart(page);
  // 4 s on screen: 2.5 s here plus the 1.5 s end hold.
  await beat(2500);
  await sceneEnd();
});
