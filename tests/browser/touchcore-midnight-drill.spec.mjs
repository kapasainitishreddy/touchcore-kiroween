// Parameterized browser acceptance for the portable Midnight Drill pack.
// Requires Playwright (Apache-2.0) and a running app server; intentionally
// outside tests/*.mjs so the dependency-free node --test suite does not need it.
//
//   npm start
//   npx playwright test tests/browser/touchcore-midnight-drill.spec.mjs
//
// The same downloaded file is reopened in each app, which must select its own
// case. Live state is checked through the app's localStorage checkpoint and
// visible history before/after the drill.
import {test, expect} from '@playwright/test';
import {readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const apps = [
  {
    id: 'hero-trials',
    path: '/touchcore/apps/hero-trials/',
    action: '[data-move="right"]',
    caseTitle: "The keeper's midnight ward",
    storageKey: 'touchcore.hero-trials.events.v2'
  },
  {
    id: 'science-playground',
    path: '/touchcore/apps/science-playground/',
    action: '#far',
    caseTitle: 'The overnight calibration',
    storageKey: 'touchcore.science-playground.events.v3'
  }
];

for (const app of apps) {
  test(`${app.id}: built-in, export/reopen, deliberate mismatch and untouched live state`, async ({page}) => {
    await page.goto(baseURL + app.path);
    await page.locator(app.action).click();
    const liveBefore = await page.evaluate(key => localStorage.getItem(key), app.storageKey);
    const historyBefore = await page.locator('#history').textContent();

    await page.locator('details[data-drill] summary').click();
    await page.locator('[data-drill-run]').click();
    await expect(page.locator('[data-drill-status]')).toContainText('Drill passed');
    await expect(page.locator('[data-drill-title]')).toHaveText(app.caseTitle);
    await expect(page.locator('[data-drill-live]')).toContainText('verified untouched');

    const downloadPromise = page.waitForEvent('download');
    await page.locator('[data-drill-download]').click();
    const download = await downloadPromise;
    const file = join(tmpdir(), `midnight-${app.id}-${process.pid}.json`);
    await download.saveAs(file);
    try {
      const pack = JSON.parse(readFileSync(file, 'utf8'));
      expect(pack.format).toBe('touchcore-scenario-pack');
      expect(pack.version).toBe(1);
      expect(pack.cases.map(c => c.app).sort()).toEqual(['hero-trials', 'science-playground']);

      await page.locator('[data-drill-file]').setInputFiles(file);
      await expect(page.locator('[data-drill-status]')).toContainText('Drill passed');
      await expect(page.locator('[data-drill-title]')).toHaveText(app.caseTitle);
      await expect(page.locator('[data-drill-live]')).toContainText('verified untouched');

      await page.locator('[data-drill-demo]').click();
      await expect(page.locator('[data-drill-status]')).toContainText('mismatch at step 1');
      await expect(page.locator('[data-drill-verdict]')).toContainText('Deliberate expectation mismatch (demo)');
      await expect(page.locator('[data-drill-states]')).toBeVisible();
      await expect(page.locator('[data-drill-live]')).toContainText('verified untouched');

      const liveAfter = await page.evaluate(key => localStorage.getItem(key), app.storageKey);
      expect(liveAfter).toBe(liveBefore);
      expect(await page.locator('#history').textContent()).toBe(historyBefore);
    } finally {
      rmSync(file, {force: true});
    }
  });
}