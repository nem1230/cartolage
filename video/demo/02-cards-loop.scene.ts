import { beat, cardUrl, sceneEnd, sceneStart, test } from './helpers';

const STEP_MS = 800;

test('02 cards: the loop', async ({ page }) => {
  await page.goto(cardUrl('loop'));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await sceneStart(page);
  // Area → Fetch → Score → Show → Act, one step (with its arrow) at a time: 6 s in all.
  const steps = page.locator('.step');
  for (let i = 0; i < (await steps.count()); i++) {
    await steps.nth(i).evaluate((el) => {
      el.classList.add('on');
      el.previousElementSibling?.classList.add('on');
    });
    await beat(STEP_MS);
  }
  await beat(500);
  await sceneEnd();
});
