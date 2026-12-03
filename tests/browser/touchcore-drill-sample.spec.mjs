// Browser acceptance for the built-in failing sample in Midnight Drill.
// Requires Playwright and a running app server; intentionally outside
// tests/*.mjs so the dependency-free node --test suite does not need it.
//
//   npm start
//   npx playwright test tests/browser/touchcore-drill-sample.spec.mjs
//
// Each app is reached from the landing page's existing Midnight Drill links at
// phone width. The sample must show a real field-level report, move focus to
// it, export a shortened file that reopens identically, and leave live state,
// history and the user's own imported files alone.
import {test, expect} from '@playwright/test';
import {readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const mobile = {width: 390, height: 844};
const LABEL = 'Sample assertion (intentionally fails)';
const apps = [
  {
    id: 'hero-trials', index: 0, path: '/touchcore/apps/hero-trials/', play: '[data-move="right"]',
    entry: 'Crypt ward · Hero Trials ↗', storageKey: 'touchcore.hero-trials.events.v2',
    step: 2, action: 'MOVE {"direction":"up"}', row: ['state.energy', '2', '3']
  },
  {
    id: 'science-playground', index: 1, path: '/touchcore/apps/science-playground/', play: '#far',
    entry: 'Overnight calibration · Science Lab ↗', storageKey: 'touchcore.science-playground.events.v3',
    step: 3, action: 'SET_MASS {"value":6}',
    row: ['state.message', '"At source mass 6.0 and probe distance 5.0, relative signal = 0.20."', '"At source mass 6.0 and probe distance 5.0, relative signal = 0.24."']
  }
];

const files = [];
const tempFile = name => { const file = join(tmpdir(), `sample-${process.pid}-${name}`); files.push(file); return file; };
test.afterAll(() => { for (const file of files) rmSync(file, {force: true}); });

async function saveDownload(page, trigger, name) {
  const promise = page.waitForEvent('download');
  await trigger();
  const download = await promise;
  const file = tempFile(name);
  await download.saveAs(file);
  return {file, suggested: download.suggestedFilename()};
}

const rows = page => page.locator('[data-drill-diff-rows] tr').evaluateAll(trs => trs.map(tr => [...tr.children].map(cell => (cell.querySelector('code') || cell).textContent.trim())));

for (const app of apps) {
  test(`${app.id}: landing → failing sample → focused report → identical fresh re-import`, async ({page, browser}) => {
    await page.setViewportSize(mobile);
    await page.goto(baseURL + app.path);
    await page.locator(app.play).click();
    const liveBefore = await page.evaluate(key => localStorage.getItem(key), app.storageKey);

    await page.goto(baseURL + '/touchcore/');
    await expect(page.locator('[data-quickstart]')).toContainText('Run failing sample');
    await page.getByRole('link', {name: app.entry}).click();
    await expect(page.locator('details[data-drill]')).toHaveAttribute('open', '');
    const historyBefore = await page.locator('#history').textContent();

    await page.getByRole('button', {name: 'Run failing sample'}).click();
    await expect(page.locator('[data-drill-status]')).toHaveText(`${LABEL}: failed as intended at step ${app.step}. The regression report is below.`);
    await expect(page.locator('#drill-report-title')).toBeFocused();
    await expect(page.locator('#drill-report-title')).toBeInViewport();
    await expect(page.locator('[data-drill-title]')).toContainText(LABEL);
    await expect(page.locator('[data-drill-verdict]')).toContainText(`${LABEL}: First mismatch at step ${app.step}.`);
    await expect(page.locator('[data-drill-report-summary]')).toHaveText(`First divergence at step ${app.step}, after action ${app.step}: ${app.action}. 1 field differs.`);
    expect(await rows(page)).toEqual([app.row]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    const exported = await saveDownload(page, () => page.locator('[data-drill-report-export]').click(), `${app.id}-sample-regression.json`);
    expect(exported.suggested).toBe(`touchcore-${app.id}-regression-step-${app.step}.json`);
    const regression = JSON.parse(readFileSync(exported.file, 'utf8'));
    expect(regression.cases).toHaveLength(1);
    expect(regression.cases[0].actions).toHaveLength(app.step);
    expect(regression.cases[0].title).toContain(LABEL);
    expect(regression.cases[0].backstory.startsWith(LABEL)).toBe(true);

    await page.locator('[data-drill-run]').click();
    await expect(page.locator('[data-drill-status]')).toHaveText('Drill passed: actual states match.');
    await expect(page.locator('[data-drill-report]')).toBeHidden();
    await expect(page.locator('[data-drill-report-export]')).toBeDisabled();

    await page.getByRole('button', {name: 'Run failing sample'}).click();
    await expect(page.locator('[data-drill-report]')).toBeVisible();
    const builtIn = await saveDownload(page, () => page.locator('[data-drill-download]').click(), `${app.id}-pack.json`);
    const userPack = JSON.parse(readFileSync(builtIn.file, 'utf8'));
    expect(JSON.stringify(userPack)).not.toContain(LABEL);
    userPack.cases[app.index].expected[1].state.message = 'my own edit';
    const userFile = tempFile(`${app.id}-user.json`);
    const userText = JSON.stringify(userPack, null, 2);
    writeFileSync(userFile, userText);
    await page.locator('[data-drill-file]').setInputFiles(userFile);
    await expect(page.locator('[data-drill-status]')).toHaveText('Drill found a mismatch at step 1.');
    await expect(page.locator('[data-drill-title]')).not.toContainText(LABEL);
    expect((await rows(page))[0][0]).toBe('state.message');
    expect(readFileSync(userFile, 'utf8')).toBe(userText);

    expect(await page.evaluate(key => localStorage.getItem(key), app.storageKey)).toBe(liveBefore);
    expect(await page.locator('#history').textContent()).toBe(historyBefore);

    const fresh = await browser.newContext({viewport: mobile});
    try {
      const freshPage = await fresh.newPage();
      await freshPage.goto(baseURL + app.path + '#midnight-drill');
      await freshPage.locator('[data-drill-file]').setInputFiles(exported.file);
      await expect(freshPage.locator('[data-drill-status]')).toHaveText(`Drill found a mismatch at step ${app.step}.`);
      expect(await rows(freshPage)).toEqual([app.row]);
      const again = await saveDownload(freshPage, () => freshPage.locator('[data-drill-report-export]').click(), `${app.id}-sample-again.json`);
      expect(readFileSync(again.file, 'utf8')).toBe(readFileSync(exported.file, 'utf8'));
    } finally {
      await fresh.close();
    }
  });
}