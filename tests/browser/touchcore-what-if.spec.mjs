// Browser acceptance for "What if" from a replay step.
// Requires Playwright and a running app server; intentionally outside
// tests/*.mjs so the dependency-free node --test suite does not need it.
//
//   npm start
//   npx playwright test tests/browser/touchcore-what-if.spec.mjs
//
// Uses the real native controls in both apps, visits history, saves a branch,
// and checks that hypothetical actions never change the live checkpoint,
// visible history, position, redo or saved branch.
import {test, expect} from '@playwright/test';

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const mobile = {width: 390, height: 844};

async function openInspector(page) {
  await page.locator('[data-trace]').click();
  await expect(page.locator('[data-theater]')).toBeVisible();
  await expect(page.locator('[data-what-if]')).toBeVisible();
}

test('Hero Trials: what-if from live and saved-branch snapshots stays isolated', async ({page}) => {
  await page.setViewportSize(mobile);
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-move="down"]').click();
  await page.locator('[data-fork]').click();
  await page.locator('[data-move="left"]').click();
  const liveBefore = await page.evaluate(key => localStorage.getItem(key), 'touchcore.hero-trials.events.v2');
  const historyBefore = await page.locator('#history').textContent();

  await openInspector(page);
  await page.locator('[data-theater-forward]').click();
  await expect(page.locator('[data-theater-action]')).toContainText('Step 1 · Move right');
  await expect(page.locator('[data-what-if-recorded]')).toContainText('Recorded next action: Move down');

  await page.locator('[data-what-if-action="0"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-what-if-result]')).toBeVisible();
  await expect(page.locator('[data-what-if-summary]')).toContainText('What if · Move up');
  await expect(page.locator('[data-what-if-summary]')).toContainText('untouched');
  await expect(page.locator('[data-what-if-changes]')).toContainText('y:');
  expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.hero-trials.events.v2')).toBe(liveBefore);
  expect(await page.locator('#history').textContent()).toBe(historyBefore);

  await page.locator('[data-theater-forward]').click();
  await expect(page.locator('[data-what-if-result]')).toBeHidden();

  await page.locator('[data-theater-source]').selectOption('branch');
  await expect(page.locator('[data-theater-note]')).toContainText('Saved branch snapshot');
  await page.locator('[data-theater-forward]').click();
  await page.locator('[data-what-if-action="2"]').click();
  await expect(page.locator('[data-what-if-summary]')).toContainText('What if · Move left');
  await expect(page.locator('[data-what-if-summary]')).toContainText('untouched');
  expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.hero-trials.events.v2')).toBe(liveBefore);

  await page.locator('[data-trace]').click();
  await expect(page.locator('[data-theater]')).toBeHidden();
  await page.locator('[data-trace]').click();
  await expect(page.locator('[data-what-if-result]')).toBeHidden();
});

test('Science Playground: NUDGE what-ifs use the captured replay and leave storage alone', async ({page}) => {
  await page.setViewportSize(mobile);
  await page.goto(baseURL + '/touchcore/apps/science-playground/');
  await page.locator('#far').click();
  await page.locator('#near').click();
  await page.locator('#far').click();
  await page.locator('[data-fork]').click();
  await page.locator('#near').click();

  await openInspector(page);
  await page.locator('#far').click();
  await expect(page.locator('[data-theater-note]')).toContainText('Live route changed');
  const liveBefore = await page.evaluate(key => localStorage.getItem(key), 'touchcore.science-playground.events.v3');
  const historyBefore = await page.locator('#history').textContent();

  await page.locator('[data-theater-forward]').click();
  await expect(page.locator('[data-what-if-recorded]')).toContainText('Recorded next action: Nudge nearer');
  await page.locator('[data-what-if-action="0"]').click();
  await expect(page.locator('[data-what-if-summary]')).toContainText('What if · Nudge nearer');
  await expect(page.locator('[data-what-if-summary]')).toContainText('isolated fork');
  await expect(page.locator('[data-what-if-changes]')).toContainText('distance:');
  expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.science-playground.events.v3')).toBe(liveBefore);
  expect(await page.locator('#history').textContent()).toBe(historyBefore);

  await page.locator('[data-theater-source]').selectOption('branch');
  await page.locator('[data-theater-forward]').click();
  await page.locator('[data-what-if-action="1"]').click();
  await expect(page.locator('[data-what-if-summary]')).toContainText('What if · Nudge farther');
  await expect(page.locator('[data-what-if-changes]')).toContainText('distance:');
  expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.science-playground.events.v3')).toBe(liveBefore);
});