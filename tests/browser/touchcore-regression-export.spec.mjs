// Browser acceptance for the single-action capture/export regression.
// Requires Playwright and a running app server; it is intentionally outside
// tests/*.mjs so the dependency-free node --test suite does not need it.
//
//   npm start
//   npx playwright test tests/browser/touchcore-regression-export.spec.mjs
//
// The exported test is saved into tests/ so its real reducer imports resolve,
// then executed as a normal node --test child process.
import {test, expect} from '@playwright/test';
import {spawnSync} from 'node:child_process';
import {rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';

async function captureAndRun(page, {app, path, action, expectedFile}) {
  await page.goto(baseURL + path);
  await page.locator(action).click();
  await page.locator('details[data-regression] summary').click();
  await page.locator('[data-regression-step]').fill('1');
  await page.locator('[data-regression-capture]').click();
  await expect(page.locator('[data-regression-status]')).toContainText('Assertion captured at step 1 of 1.');
  await expect(page.locator('[data-regression-export]')).toBeEnabled();

  const downloadPromise = page.waitForEvent('download');
  await page.locator('[data-regression-export]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(expectedFile);

  const target = join(repoRoot, 'tests', `tmp-browser-${app}-${process.pid}.test.mjs`);
  await download.saveAs(target);
  try {
    const env = {...process.env};
    delete env.NODE_TEST_CONTEXT;
    const passing = spawnSync(process.execPath, ['--test', target], {cwd: repoRoot, encoding: 'utf8', env});
    expect(passing.status, passing.stdout + passing.stderr).toBe(0);
    const failing = spawnSync(process.execPath, ['--test', target], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: {...env, TOUCHCORE_REGRESSION_DEMO_FAIL: '1'}
    });
    expect(failing.status, failing.stdout + failing.stderr).toBe(1);
    expect(failing.stdout + failing.stderr).toContain('First failing step: 1');
  } finally {
    rmSync(target, {force: true});
  }
}

test('Hero Trials: one Move right captures step 1 and exports a runnable test', async ({page}) => {
  await captureAndRun(page, {
    app: 'hero',
    path: '/touchcore/apps/hero-trials/',
    action: '[data-move="right"]',
    expectedFile: 'touchcore-hero-regression.test.mjs'
  });
});

test('Science Playground: one Farther action captures step 1 and exports a runnable test', async ({page}) => {
  await captureAndRun(page, {
    app: 'science',
    path: '/touchcore/apps/science-playground/',
    action: '#far',
    expectedFile: 'touchcore-science-regression.test.mjs'
  });
});