// Coordinator-runnable browser acceptance for the shared Midnight Drill
// expectation editor. Requires Playwright and a running app server:
//   npm start
//   npx playwright test tests/browser/touchcore-drill-edit-expectation.browser.cjs
//
// Covers both apps at 390px: first scalar mismatch, original/actual values,
// native-input editing, Use actual, inline malformed-number rejection, isolated
// rerun, edited-pack export, fresh re-import, unchanged original sample,
// keyboard operation, and unchanged live state/history/storage.
const {test, expect} = require('@playwright/test');
const {readFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const mobile = {width: 390, height: 844};
const LABEL = 'Sample assertion (intentionally fails)';
const apps = [
  {
    id: 'hero-trials', path: '/touchcore/apps/hero-trials/', play: '[data-move="right"]',
    storageKey: 'touchcore.hero-trials.events.v2', step: 2, field: 'energy',
    original: '2', actual: '3', message: null
  },
  {
    id: 'science-playground', path: '/touchcore/apps/science-playground/', play: '#far',
    storageKey: 'touchcore.science-playground.events.v3', step: 3, field: 'message',
    original: '0.20', actual: '0.24',
    message: 'At source mass 6.0 and probe distance 5.0, relative signal = 0.24.'
  }
];

const files = [];
test.afterAll(() => { for (const file of files) rmSync(file, {force: true}); });
const tempFile = name => { const file = join(tmpdir(), `drill-edit-${process.pid}-${name}`); files.push(file); return file; };

async function saveDownload(page, trigger, name) {
  const pending = page.waitForEvent('download');
  await trigger();
  const download = await pending;
  const file = tempFile(name);
  await download.saveAs(file);
  return {file, suggested: download.suggestedFilename(), json: JSON.parse(readFileSync(file, 'utf8'))};
}

async function openDrill(page, app) {
  await page.setViewportSize(mobile);
  await page.goto(baseURL + app.path);
  await page.locator('details[data-drill] summary').click();
}

async function noOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

async function diffRows(page) {
  return page.locator('[data-drill-diff-rows] tr').evaluateAll(rows => rows.map(row => [...row.children].map(cell => (cell.querySelector('code') || cell).textContent.trim())));
}

function trackPageErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  return errors;
}

function expectNoPageErrors(errors, when) {
  expect(errors, `uncaught page errors ${when}`).toEqual([]);
}

for (const app of apps) {
  test(`${app.id}: keyboard-safe scalar edit, isolated rerun, export and fresh re-import at 390px`, async ({page, browser}) => {
    const pageErrors = trackPageErrors(page);
    await page.setViewportSize(mobile);
    await page.goto(baseURL + app.path);
    await page.locator(app.play).click();
    const storageBefore = await page.evaluate(key => localStorage.getItem(key), app.storageKey);
    const historyBefore = await page.locator('#history').textContent();

    await page.locator('details[data-drill] summary').click();
    await page.locator('[data-drill-sample]').click();
    await expect(page.locator('[data-drill-status]')).toContainText(`failed as intended at step ${app.step}`);
    await expect(page.locator('[data-drill-edit]')).toBeVisible();
    await expect(page.locator('[data-drill-report]')).toBeVisible();
    const originalRows = await diffRows(page);

    await page.locator('[data-drill-edit]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-drill-edit-panel]')).toBeVisible();
    await expect(page.locator('[data-drill-edit-input]')).toBeFocused();
    await expect(page.locator('[data-drill-edit-field]')).toHaveText(`state.${app.field}`);
    await expect(page.locator('[data-drill-edit-original]')).toContainText(app.original);
    await expect(page.locator('[data-drill-edit-actual]')).toContainText(app.actual);
    expectNoPageErrors(pageErrors, `while opening Edit expectation in ${app.id}`);

    if (app.id === 'hero-trials') {
      await page.locator('[data-drill-edit-input]').fill('1.2.3');
      await expect(page.locator('[data-drill-edit-input]')).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator('[data-drill-edit-feedback]')).toContainText('valid number');
      await expect(page.locator('[data-drill-rerun]')).toBeDisabled();
      await expect(page.locator('[data-drill-export-edited]')).toBeDisabled();
    }

    await page.locator('[data-drill-use-actual]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-drill-edit-input]')).toHaveAttribute('aria-invalid', 'false');
    await expect(page.locator('[data-drill-edit-input]')).toHaveValue(app.message || app.actual);
    expectNoPageErrors(pageErrors, `after Use actual in ${app.id}`);
    await page.locator('[data-drill-rerun]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-drill-edit-status]')).toContainText('Edited clone passed');
    await expect(page.locator('[data-drill-edit-status]')).toContainText('isolated reducer');
    await expect(page.locator('[data-drill-export-edited]')).toBeEnabled();
    expectNoPageErrors(pageErrors, `after isolated Rerun in ${app.id}`);

    // The original mismatch, its failing-prefix export and the live game stay put.
    await expect(page.locator('[data-drill-report]')).toBeVisible();
    expect(await diffRows(page)).toEqual(originalRows);
    await expect(page.locator('[data-drill-report-export]')).toBeEnabled();
    expect(await page.evaluate(key => localStorage.getItem(key), app.storageKey)).toBe(storageBefore);
    expect(await page.locator('#history').textContent()).toBe(historyBefore);
    await noOverflow(page);
    await expect(page.locator('[data-drill-edit-input]')).toHaveCSS('min-height', '44px');
    await expect(page.locator('[data-drill-rerun]')).toHaveCSS('min-height', '44px');

    const edited = await saveDownload(page, () => page.locator('[data-drill-export-edited]').click(), `${app.id}-edited.json`);
    expect(edited.suggested).toBe(`touchcore-${app.id}-edited-expectation.json`);
    const scenario = edited.json.cases.find(c => c.app === app.id);
    assertScalar(scenario.expected[app.step].state[app.field], app);

    await page.locator('[data-drill-cancel-edit]').click();
    await expect(page.locator('[data-drill-edit-panel]')).toBeHidden();
    await expect(page.locator('[data-drill-edit]')).toBeVisible();
    await page.locator('[data-drill-edit]').click();
    await expect(page.locator('[data-drill-edit-input]')).toHaveValue(app.message ? app.message.replace('0.24', '0.20') : app.original);

    const fresh = await browser.newContext({viewport: mobile});
    try {
      const freshPage = await fresh.newPage();
      await freshPage.goto(baseURL + app.path);
      await freshPage.locator('details[data-drill] summary').click();
      const freshStorage = await freshPage.evaluate(key => localStorage.getItem(key), app.storageKey);
      await freshPage.locator('[data-drill-file]').setInputFiles(edited.file);
      await expect(freshPage.locator('[data-drill-status]')).toHaveText('Drill passed: actual states match.');
      await expect(freshPage.locator('[data-drill-report]')).toBeHidden();
      await expect(freshPage.locator('[data-drill-live]')).toContainText('verified untouched');
      expect(await freshPage.evaluate(key => localStorage.getItem(key), app.storageKey)).toBe(freshStorage);

      // The built-in sample still fails with the original field divergence.
      await freshPage.locator('[data-drill-sample]').click();
      await expect(freshPage.locator('[data-drill-status]')).toContainText(`failed as intended at step ${app.step}`);
      expect((await diffRows(freshPage))[0][0]).toBe(`state.${app.field}`);
      expect((await diffRows(freshPage))[0][1]).toContain(app.original);
      expect((await diffRows(freshPage))[0][2]).toContain(app.actual);
    } finally {
      await fresh.close();
    }
  });
}

function assertScalar(actual, app) {
  if (app.id === 'hero-trials') expect(actual).toBe(3);
  else expect(actual).toBe(app.message);
}
