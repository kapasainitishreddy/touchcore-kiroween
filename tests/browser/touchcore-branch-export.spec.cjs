// Browser acceptance for saved-branch replay export.
// Requires Playwright and a running app server:
//   npm start
//   npx playwright test tests/browser/touchcore-branch-export.spec.cjs
const {test, expect} = require('@playwright/test');
const {readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const heroKey = 'touchcore.hero-trials.events.v2';
const branchKey = heroKey + '.branch';

test.use({viewport: {width: 390, height: 844}});

test('saved branch exports without changing live state and reopens in a fresh context', async ({page, browser}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-fork]').click();
  await expect(page.locator('[data-branch-status]')).toContainText('Branch point saved on this device (step 1).');
  await page.locator('[data-move="up"]').click();

  const liveCheckpoint = await page.evaluate(key => localStorage.getItem(key), heroKey);
  const savedBranch = await page.evaluate(key => localStorage.getItem(key), branchKey);
  const liveHistory = await page.locator('#history').textContent();
  const scrubber = await page.locator('[data-scrub-out]').textContent();

  await page.locator('details[data-replay] summary').click();
  await expect(page.locator('[data-replay-branch-export]')).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-replay-branch-export]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('touchcore-hero-trials-saved-branch-replay.json');
  const file = join(tmpdir(), `touchcore-branch-${process.pid}.json`);
  await download.saveAs(file);

  try {
    const envelope = JSON.parse(readFileSync(file, 'utf8'));
    expect(envelope.format).toBe('touchcore-replay');
    expect(envelope.version).toBe(2);
    expect(envelope.app).toBe('hero-trials');
    expect(envelope.payload.events.length).toBe(1);

    // Export must not touch live state, history, position or either slot.
    expect(await page.evaluate(key => localStorage.getItem(key), heroKey)).toBe(liveCheckpoint);
    expect(await page.evaluate(key => localStorage.getItem(key), branchKey)).toBe(savedBranch);
    await expect(page.locator('#history')).toHaveText(liveHistory);
    await expect(page.locator('[data-scrub-out]')).toHaveText(scrubber);

    const fresh = await browser.newContext();
    const freshPage = await fresh.newPage();
    await freshPage.goto(baseURL + '/touchcore/apps/hero-trials/');
    await freshPage.locator('details[data-replay] summary').click();
    await freshPage.locator('[data-import]').setInputFiles(file);
    await expect(freshPage.locator('[data-replay-status]')).toContainText('Preview ready');
    await expect(freshPage.locator('[data-replay-summary]')).toContainText('1 events');
    await freshPage.locator('[data-replay-apply]').click();
    await expect(freshPage.locator('[data-replay-status]')).toContainText('Replay applied atomically');
    await expect(freshPage.locator('#history li')).toHaveCount(1);

    await freshPage.goto(baseURL + '/touchcore/apps/science-playground/');
    await freshPage.locator('details[data-replay] summary').click();
    await freshPage.locator('[data-import]').setInputFiles(file);
    await expect(freshPage.locator('[data-replay-status]')).toContainText('Replay error:');
    await expect(freshPage.locator('[data-replay-status]')).toContainText('Hero Trials');
    await expect(freshPage.locator('[data-replay-status]')).toContainText('not Science Playground');
    await fresh.close();
  } finally {
    rmSync(file, {force: true});
  }
});