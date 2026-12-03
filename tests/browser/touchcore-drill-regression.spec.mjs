// Browser acceptance for the Midnight Drill regression report.
// Requires Playwright and a running app server; intentionally outside
// tests/*.mjs so the dependency-free node --test suite does not need it.
//
//   npm start
//   npx playwright test tests/browser/touchcore-drill-regression.spec.mjs
//
// Failing files are the app's own downloaded pack with one expectation edited,
// as a developer would do. Each exported regression is reopened in a fresh
// browser context and must show the same mismatch and the same field rows.
import {test, expect} from '@playwright/test';
import {readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const mobile = {width: 390, height: 844};
const apps = [
  {
    id: 'hero-trials', index: 0, path: '/touchcore/apps/hero-trials/', play: '[data-move="right"]',
    storageKey: 'touchcore.hero-trials.events.v2',
    edit: {step: 2, field: 'energy', value: 9}, action: 'MOVE {"direction":"up"}',
    row: ['state.energy', '9', '3']
  },
  {
    id: 'science-playground', index: 1, path: '/touchcore/apps/science-playground/', play: '#far',
    storageKey: 'touchcore.science-playground.events.v3',
    edit: {step: 3, field: 'mass', value: 7}, action: 'SET_MASS {"value":6}',
    row: ['state.mass', '7', '6']
  }
];

const files = [];
const tempFile = name => { const file = join(tmpdir(), `drill-${process.pid}-${name}`); files.push(file); return file; };
test.afterAll(() => { for (const file of files) rmSync(file, {force: true}); });

async function openDrill(page, app) {
  await page.setViewportSize(mobile);
  await page.goto(baseURL + app.path);
  await page.locator('details[data-drill] summary').click();
}

async function saveDownload(page, trigger, name) {
  const promise = page.waitForEvent('download');
  await trigger();
  const download = await promise;
  const file = tempFile(name);
  await download.saveAs(file);
  return {file, suggested: download.suggestedFilename()};
}

async function rows(page) {
  return page.locator('[data-drill-diff-rows] tr').evaluateAll(trs => trs.map(tr => [...tr.children].map(cell => (cell.querySelector('code') || cell).textContent.trim())));
}

async function noHorizontalOverflow(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const app of apps) {
  test(`${app.id}: success, then mismatched import, export and identical fresh reproduction`, async ({page, browser}) => {
    await openDrill(page, app);
    await page.locator(app.play).click();
    const liveBefore = await page.evaluate(key => localStorage.getItem(key), app.storageKey);
    const historyBefore = await page.locator('#history').textContent();

    await page.locator('[data-drill-run]').click();
    await expect(page.locator('[data-drill-status]')).toHaveText('Drill passed: actual states match.');
    await expect(page.locator('[data-drill-report]')).toBeHidden();
    await expect(page.locator('[data-drill-report-export]')).toBeDisabled();

    const builtIn = await saveDownload(page, () => page.locator('[data-drill-download]').click(), `${app.id}-pack.json`);
    const pack = JSON.parse(readFileSync(builtIn.file, 'utf8'));
    pack.cases[app.index].expected[app.edit.step].state[app.edit.field] = app.edit.value;
    const edited = tempFile(`${app.id}-edited.json`);
    writeFileSync(edited, JSON.stringify(pack, null, 2));

    await page.locator('[data-drill-file]').setInputFiles(edited);
    await expect(page.locator('[data-drill-status]')).toHaveText(`Drill found a mismatch at step ${app.edit.step}.`);
    await expect(page.locator('[data-drill-report]')).toBeVisible();
    await expect(page.locator('[data-drill-report-summary]')).toHaveText(`First divergence at step ${app.edit.step}, after action ${app.edit.step}: ${app.action}. 1 field differs.`);
    expect(await rows(page)).toEqual([app.row]);
    await expect(page.locator('[data-drill-report-note]')).toContainText('Deterministic');
    await noHorizontalOverflow(page);
    const label = await page.locator('[data-drill-diff-rows] td').first().evaluate(cell => getComputedStyle(cell, '::before').content);
    expect(label).toContain('Expected');

    await page.locator('[data-drill-diff]').focus();
    await expect(page.locator('[data-drill-diff]')).toBeFocused();
    await page.locator('[data-drill-report-export]').focus();
    const exported = await saveDownload(page, () => page.keyboard.press('Enter'), `${app.id}-regression.json`);
    expect(exported.suggested).toBe(`touchcore-${app.id}-regression-step-${app.edit.step}.json`);
    await expect(page.locator('[data-drill-report-status]')).toContainText('Failing scenario exported');
    const regression = JSON.parse(readFileSync(exported.file, 'utf8'));
    expect(regression.format).toBe('touchcore-scenario-pack');
    expect(regression.version).toBe(1);
    expect(regression.cases).toHaveLength(1);
    expect(regression.cases[0].actions).toEqual(pack.cases[app.index].actions.slice(0, app.edit.step));
    expect(regression.cases[0].expected).toEqual(pack.cases[app.index].expected.slice(0, app.edit.step + 1));
    expect(regression.cases[0].expected[app.edit.step].state[app.edit.field]).toBe(app.edit.value);

    expect(await page.evaluate(key => localStorage.getItem(key), app.storageKey)).toBe(liveBefore);
    expect(await page.locator('#history').textContent()).toBe(historyBefore);

    const fresh = await browser.newContext();
    try {
      const freshPage = await fresh.newPage();
      await openDrill(freshPage, app);
      await freshPage.locator('[data-drill-file]').setInputFiles(exported.file);
      await expect(freshPage.locator('[data-drill-status]')).toHaveText(`Drill found a mismatch at step ${app.edit.step}.`);
      expect(await rows(freshPage)).toEqual([app.row]);
      await expect(freshPage.locator('[data-drill-live]')).toHaveText('Live state and history verified untouched.');
      const again = await saveDownload(freshPage, () => freshPage.locator('[data-drill-report-export]').click(), `${app.id}-again.json`);
      expect(JSON.parse(readFileSync(again.file, 'utf8'))).toEqual(regression);
    } finally {
      await fresh.close();
    }
  });

  test(`${app.id}: baseline, demonstration and invalid-import states stay distinct`, async ({page, browser}) => {
    await openDrill(page, app);
    const builtIn = await saveDownload(page, () => page.locator('[data-drill-download]').click(), `${app.id}-pack2.json`);
    const pack = JSON.parse(readFileSync(builtIn.file, 'utf8'));
    const field = Object.keys(pack.cases[app.index].expected[0].state)[0];
    pack.cases[app.index].expected[0].state[field] = 'baseline-edit';
    const baseline = tempFile(`${app.id}-baseline.json`);
    writeFileSync(baseline, JSON.stringify(pack));
    await page.locator('[data-drill-file]').setInputFiles(baseline);
    await expect(page.locator('[data-drill-status]')).toHaveText('Drill found a mismatch at step 0.');
    await expect(page.locator('[data-drill-report-summary]')).toContainText('Baseline differs at step 0, before any action.');
    const zero = await saveDownload(page, () => page.locator('[data-drill-report-export]').click(), `${app.id}-zero.json`);
    expect(zero.suggested).toBe(`touchcore-${app.id}-regression-step-0.json`);
    const zeroPack = JSON.parse(readFileSync(zero.file, 'utf8'));
    expect(zeroPack.cases[0].actions).toEqual([]);
    expect(zeroPack.cases[0].expected).toHaveLength(1);

    await page.locator('[data-drill-demo]').click();
    await expect(page.locator('[data-drill-report-summary]')).toContainText('Demonstration (deliberate mismatch): First divergence at step 1');
    await expect(page.locator('[data-drill-report-note]')).toContainText('Demonstration file, separate from your own packs.');
    const demo = await saveDownload(page, () => page.locator('[data-drill-report-export]').click(), `${app.id}-demo.json`);
    expect(demo.suggested).toBe(`touchcore-${app.id}-regression-demo-step-1.json`);
    await expect(page.locator('[data-drill-report-status]')).toContainText('Demonstration file exported');
    const demoPack = JSON.parse(readFileSync(demo.file, 'utf8'));
    expect(demoPack.description).toMatch(/^Demonstration only/);
    expect(demoPack.cases[0].expected[1].state).toEqual({__midnightDrill: 'deliberate expectation mismatch'});

    const invalid = tempFile(`${app.id}-invalid.json`);
    writeFileSync(invalid, '{"format":"touchcore-scenario-pack","version":1');
    await page.locator('[data-drill-file]').setInputFiles(invalid);
    await expect(page.locator('[data-drill-status]')).toContainText('Pack rejected');
    await expect(page.locator('[data-drill-report]')).toBeHidden();
    await expect(page.locator('[data-drill-report-export]')).toBeDisabled();

    await page.locator('[data-drill-run]').click();
    await expect(page.locator('[data-drill-status]')).toHaveText('Drill passed: actual states match.');
    await expect(page.locator('[data-drill-report]')).toBeHidden();

    for (const file of [zero.file, demo.file]) {
      const fresh = await browser.newContext();
      try {
        const freshPage = await fresh.newPage();
        await openDrill(freshPage, app);
        await freshPage.locator('[data-drill-file]').setInputFiles(file);
        await expect(freshPage.locator('[data-drill-status]')).toHaveText(`Drill found a mismatch at step ${file === zero.file ? 0 : 1}.`);
        if (file === demo.file) await expect(freshPage.locator('[data-drill-report-summary]')).toContainText('Demonstration (deliberate mismatch)');
        else await expect(freshPage.locator('[data-drill-report-summary]')).not.toContainText('Demonstration');
      } finally {
        await fresh.close();
      }
    }
  });
}