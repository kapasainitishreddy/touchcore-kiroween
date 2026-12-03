// Browser acceptance for durable saved branches.
// Requires Playwright and a running app server:
//   npm start
//   npx playwright test tests/browser/touchcore-durable-branch.spec.cjs
const {test, expect} = require('@playwright/test');

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const heroKey = 'touchcore.hero-trials.events.v2';
const scienceKey = 'touchcore.science-playground.events.v3';

test.use({viewport: {width: 390, height: 844}});

test('Hero branch survives reload, compares, restores, and a failed overwrite keeps the prior branch', async ({page}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-fork]').click();
  await expect(page.locator('[data-branch-status]')).toContainText('Branch point saved on this device (step 1).');
  const savedRaw = await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey);
  expect(savedRaw).toBeTruthy();

  await page.locator('[data-move="up"]').click();
  const liveHistory = await page.locator('#history').textContent();

  // Simulate a full storage failure for the branch slot only.
  await page.evaluate(key => {
    window.__originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, value) {
      if (k === key + '.branch') throw new Error('QuotaExceededError');
      return window.__originalSetItem.call(this, k, value);
    };
  }, heroKey);
  await page.locator('[data-fork]').click();
  await expect(page.locator('[data-branch-status]')).toContainText('Previous saved branch is unchanged.');
  await expect(page.locator('.toast')).toContainText('Branch not saved');
  expect(await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey)).toBe(savedRaw);
  await page.evaluate(() => { Storage.prototype.setItem = window.__originalSetItem; });

  await page.reload();
  await expect(page.locator('[data-return]')).toBeEnabled();
  await expect(page.locator('[data-compare]')).toBeEnabled();
  await expect(page.locator('[data-branch-status]')).toContainText('Saved branch restored');
  await expect(page.locator('#history')).toHaveText(liveHistory);

  await page.locator('[data-compare]').click();
  await expect(page.locator('[data-compare-panel]')).toBeVisible();
  await expect(page.locator('[data-compare-summary]')).toContainText('First divergence at step 2');

  let returnMessage = '';
  page.once('dialog', async dialog => { returnMessage = dialog.message(); await dialog.accept(); });
  await page.locator('[data-return]').click();
  expect(returnMessage).toContain('Export versioned replay');
  await expect(page.locator('[data-branch-status]')).toContainText('Returned to saved branch (step 1).');
  await expect(page.locator('#history li')).toHaveCount(1);
});

test('Hero and Science branch slots stay isolated', async ({page}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-fork]').click();
  const heroBranch = await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey);
  expect(heroBranch).toBeTruthy();

  await page.goto(baseURL + '/touchcore/apps/science-playground/');
  await page.locator('#far').click();
  await page.locator('[data-fork]').click();
  await expect(page.locator('[data-branch-status]')).toContainText('Branch point saved on this device (step 1).');
  const scienceBranch = await page.evaluate(key => localStorage.getItem(key + '.branch'), scienceKey);
  expect(scienceBranch).toBeTruthy();
  expect(await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey)).toBe(heroBranch);

  await page.reload();
  await expect(page.locator('[data-return]')).toBeEnabled();
  await expect(page.locator('[data-compare]')).toBeEnabled();
  await expect(page.locator('[data-branch-status]')).toContainText('Saved branch restored');
});

test('a corrupt saved branch leaves live progress untouched', async ({page}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-fork]').click();
  await page.locator('[data-move="up"]').click();
  const liveCheckpoint = await page.evaluate(key => localStorage.getItem(key), heroKey);
  const liveHistory = await page.locator('#history').textContent();

  await page.evaluate(key => localStorage.setItem(key + '.branch', '{corrupt json'), heroKey);
  await page.reload();

  await expect(page.locator('[data-return]')).toBeDisabled();
  await expect(page.locator('[data-compare]')).toBeDisabled();
  await expect(page.locator('[data-branch-status]')).toContainText('invalid');
  await expect(page.locator('[data-branch-status]')).toContainText('unchanged');
  expect(await page.evaluate(key => localStorage.getItem(key), heroKey)).toBe(liveCheckpoint);
  await expect(page.locator('#history')).toHaveText(liveHistory);
});
test('cancelling Return leaves live state, redo, comparison and both slots unchanged', async ({page}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-move="up"]').click();
  await page.locator('[data-fork]').click();
  const branchRaw = await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey);

  await page.locator('[data-compare]').click();
  await page.locator('#undo').click();
  const liveCheckpoint = await page.evaluate(key => localStorage.getItem(key), heroKey);
  const liveHistory = await page.locator('#history').textContent();
  const comparison = await page.locator('[data-compare-summary]').textContent();

  let cancelMessage = '';
  page.once('dialog', async dialog => { cancelMessage = dialog.message(); await dialog.dismiss(); });
  await page.locator('[data-return]').click();
  expect(cancelMessage).toContain('Export versioned replay');

  await expect(page.locator('#history')).toHaveText(liveHistory);
  await expect(page.locator('[data-compare-summary]')).toHaveText(comparison);
  expect(await page.evaluate(key => localStorage.getItem(key), heroKey)).toBe(liveCheckpoint);
  expect(await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey)).toBe(branchRaw);

  await page.locator('[data-redo]').click();
  await expect(page.locator('#history li')).toHaveCount(2);
});

test('Return is a no-op when the saved branch is already the live event list', async ({page}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-fork]').click();
  await page.locator('[data-move="up"]').click();
  await page.locator('#undo').click();

  let dialogShown = false;
  const onDialog = dialog => { dialogShown = true; dialog.dismiss(); };
  page.on('dialog', onDialog);
  await page.locator('[data-return]').click();
  page.off('dialog', onDialog);

  await expect(page.locator('[data-branch-status]')).toContainText('already matches');
  expect(dialogShown).toBe(false);
  await expect(page.locator('#history li')).toHaveCount(1);
  await page.locator('[data-redo]').click();
  await expect(page.locator('#history li')).toHaveCount(2);
});

test('a selective target-write failure leaves visible route, bytes, comparison and redo intact', async ({page}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-move="up"]').click();
  await page.locator('[data-fork]').click();
  await page.locator('[data-compare]').click();
  await page.locator('#undo').click();

  const liveCheckpoint = await page.evaluate(key => localStorage.getItem(key), heroKey);
  const branchRaw = await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey);
  const liveHistory = await page.locator('#history').textContent();
  const comparison = await page.locator('[data-compare-summary]').textContent();

  await page.evaluate(key => {
    window.__originalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, value) {
      if (k === key) {
        const parsed = JSON.parse(value);
        if (parsed.events && parsed.events.length === 2) throw new Error('QuotaExceededError');
      }
      return window.__originalSetItem.call(this, k, value);
    };
  }, heroKey);

  page.once('dialog', async dialog => { await dialog.accept(); });
  await page.locator('[data-return]').click();

  await expect(page.locator('[data-branch-status]')).toContainText('Could not save the saved branch on this device. Return cancelled; your live session is unchanged.');
  await expect(page.locator('#history')).toHaveText(liveHistory);
  await expect(page.locator('[data-compare-summary]')).toHaveText(comparison);
  expect(await page.evaluate(key => localStorage.getItem(key), heroKey)).toBe(liveCheckpoint);
  expect(await page.evaluate(key => localStorage.getItem(key + '.branch'), heroKey)).toBe(branchRaw);

  await page.evaluate(() => { Storage.prototype.setItem = window.__originalSetItem; });
  await page.locator('[data-redo]').click();
  await expect(page.locator('#history li')).toHaveCount(2);
});