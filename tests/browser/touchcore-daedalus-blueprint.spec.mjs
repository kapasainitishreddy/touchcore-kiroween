// Browser acceptance for the Daedalus scenario blueprint.
// Requires Playwright and a running app server; intentionally outside
// tests/*.mjs so the dependency-free node --test suite does not need it.
//
//   npm start
//   npx playwright test tests/browser/touchcore-daedalus-blueprint.spec.mjs
//
// Downloads a blueprint from a real replay step in each app, reopens the same
// file through Midnight Drill in a fresh browser context, and proves the live
// checkpoint, history and saved branch are untouched.
import {test, expect} from '@playwright/test';
import {readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const mobile = {width: 390, height: 844};

async function openInspector(page) {
  await page.locator('[data-trace]').click();
  await expect(page.locator('[data-theater]')).toBeVisible();
}

async function importPack(page, path, file) {
  await page.goto(baseURL + path);
  await page.locator('details[data-drill] summary').click();
  await page.locator('[data-drill-file]').setInputFiles(file);
}

test('Hero Trials: blueprint downloads from a live step and reopens in a fresh context', async ({page, browser}) => {
  await page.setViewportSize(mobile);
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  await page.locator('[data-move="right"]').click();
  await page.locator('[data-move="up"]').click();
  await page.locator('[data-fork]').click();
  await page.locator('[data-move="left"]').click();
  const liveBefore = await page.evaluate(key => localStorage.getItem(key), 'touchcore.hero-trials.events.v2');
  const branchBefore = await page.evaluate(key => localStorage.getItem(key), 'touchcore.hero-trials.events.v2.branch');
  const historyBefore = await page.locator('#history').textContent();

  await openInspector(page);
  await page.locator('[data-theater-forward]').click();
  await page.locator('[data-theater-forward]').click();
  await expect(page.locator('[data-theater-action]')).toContainText('Step 2 · Move up');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-blueprint]').click();
  const download = await downloadPromise;
  await expect(page.locator('[data-blueprint-status]')).toContainText('Blueprint downloaded: 2 recorded inputs with expected states.');
  const file = join(tmpdir(), `daedalus-hero-${process.pid}.json`);
  await download.saveAs(file);
  try {
    const pack = JSON.parse(readFileSync(file, 'utf8'));
    expect(pack.format).toBe('touchcore-scenario-pack');
    expect(pack.version).toBe(1);
    expect(pack.cases).toHaveLength(1);
    expect(pack.cases[0].app).toBe('hero-trials');
    expect(pack.cases[0].actions).toEqual([
      {type: 'MOVE', payload: {direction: 'right'}},
      {type: 'MOVE', payload: {direction: 'up'}}
    ]);
    expect(pack.cases[0].expected).toHaveLength(3);
    expect(pack.cases[0].expected[0].step).toBe(0);
    expect(pack.cases[0].expected[2].step).toBe(2);
    expect(pack.cases[0].backstory).toContain('recorded inputs and state');
    expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.hero-trials.events.v2')).toBe(liveBefore);
    expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.hero-trials.events.v2.branch')).toBe(branchBefore);
    expect(await page.locator('#history').textContent()).toBe(historyBefore);

    const fresh = await browser.newContext();
    try {
      const freshPage = await fresh.newPage();
      await importPack(freshPage, '/touchcore/apps/hero-trials/', file);
      await expect(freshPage.locator('[data-drill-status]')).toContainText('Drill passed: actual states match.');
      await expect(freshPage.locator('[data-drill-title]')).toContainText('Daedalus blueprint');
      await expect(freshPage.locator('[data-drill-live]')).toContainText('Live state and history verified untouched.');
    } finally {
      await fresh.close();
    }

    const tampered = join(tmpdir(), `daedalus-hero-tampered-${process.pid}.json`);
    const changed = structuredClone(pack);
    changed.cases[0].expected[1].state = {...changed.cases[0].expected[1].state, x: 99};
    writeFileSync(tampered, JSON.stringify(changed, null, 2));
    try {
      const fresh = await browser.newContext();
      try {
        const freshPage = await fresh.newPage();
        await importPack(freshPage, '/touchcore/apps/hero-trials/', tampered);
        await expect(freshPage.locator('[data-drill-status]')).toContainText('Drill found a mismatch at step 1.');
        await expect(freshPage.locator('[data-drill-verdict]')).toContainText('First mismatch at step 1.');
      } finally {
        await fresh.close();
      }
    } finally {
      rmSync(tampered, {force: true});
    }
  } finally {
    rmSync(file, {force: true});
  }
});

test('Science Playground: blueprint uses real NUDGE inputs and reopens in a fresh context', async ({page, browser}) => {
  await page.setViewportSize(mobile);
  await page.goto(baseURL + '/touchcore/apps/science-playground/');
  await page.locator('#far').click();
  await page.locator('#near').click();
  await page.locator('#far').click();
  await page.locator('[data-fork]').click();
  await page.locator('#near').click();
  const liveBefore = await page.evaluate(key => localStorage.getItem(key), 'touchcore.science-playground.events.v3');
  const branchBefore = await page.evaluate(key => localStorage.getItem(key), 'touchcore.science-playground.events.v3.branch');
  const historyBefore = await page.locator('#history').textContent();

  await openInspector(page);
  await page.locator('[data-theater-forward]').click();
  await page.locator('[data-theater-forward]').click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-blueprint]').click();
  const download = await downloadPromise;
  await expect(page.locator('[data-blueprint-status]')).toContainText('Blueprint downloaded: 2 recorded inputs with expected states.');
  const file = join(tmpdir(), `daedalus-science-${process.pid}.json`);
  await download.saveAs(file);
  try {
    const pack = JSON.parse(readFileSync(file, 'utf8'));
    expect(pack.cases[0].app).toBe('science-playground');
    expect(pack.cases[0].actions).toEqual([
      {type: 'NUDGE', payload: {value: 0.5}},
      {type: 'NUDGE', payload: {value: -0.5}}
    ]);
    expect(pack.cases[0].expected).toHaveLength(3);
    expect(pack.cases[0].expected[0].step).toBe(0);
    expect(pack.cases[0].expected[0].state).toMatchObject({mass: 5, distance: 4});
    expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.science-playground.events.v3')).toBe(liveBefore);
    expect(await page.evaluate(key => localStorage.getItem(key), 'touchcore.science-playground.events.v3.branch')).toBe(branchBefore);
    expect(await page.locator('#history').textContent()).toBe(historyBefore);

    const fresh = await browser.newContext();
    try {
      const freshPage = await fresh.newPage();
      await importPack(freshPage, '/touchcore/apps/science-playground/', file);
      await expect(freshPage.locator('[data-drill-status]')).toContainText('Drill passed: actual states match.');
      await expect(freshPage.locator('[data-drill-live]')).toContainText('Live state and history verified untouched.');
    } finally {
      await fresh.close();
    }
  } finally {
    rmSync(file, {force: true});
  }
});