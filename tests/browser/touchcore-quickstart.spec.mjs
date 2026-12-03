// Browser acceptance for the landing-page first-run quickstart.
// Requires Playwright and a running app server; intentionally outside
// tests/*.mjs so the dependency-free node --test suite does not need it.
//
//   npm start
//   npx playwright test tests/browser/touchcore-quickstart.spec.mjs
//
// Each test uses a fresh browser context, so both apps start from their real
// initial state and the quoted first-action results are exact.
import {test, expect} from '@playwright/test';

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const landing = baseURL + '/touchcore/';
const mobile = {width: 390, height: 844};

async function noHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test('quickstart fits 390px and its links are reachable by keyboard in reading order', async ({page}) => {
  await page.setViewportSize(mobile);
  await page.goto(landing);
  const quickstart = page.getByRole('region', {name: 'First run · two minutes'});
  await expect(quickstart).toBeVisible();
  await expect(quickstart.locator('ol > li')).toHaveCount(2);
  await noHorizontalOverflow(page);
  const columns = await quickstart.locator('ol').evaluate(node => getComputedStyle(node).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(1);

  const expected = ['touchcore/core/engine.js', 'apps/hero-trials/game.js', 'Open Hero Trials', 'apps/science-playground/lab.js', 'Open Science Playground'];
  await quickstart.locator('a').first().focus();
  for (const [index, name] of expected.entries()) {
    if (index > 0) await page.keyboard.press('Tab');
    const active = await page.evaluate(() => ({text: document.activeElement.textContent.trim(), outline: getComputedStyle(document.activeElement).outlineStyle}));
    expect(active.text).toBe(name);
    expect(active.outline).not.toBe('none');
  }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/touchcore\/apps\/science-playground\/$/);
});

test('Hero Trials: landing → app first actions by button and keyboard → back to landing', async ({page}) => {
  await page.setViewportSize(mobile);
  await page.goto(landing);
  await page.getByRole('link', {name: 'Open Hero Trials'}).click();
  await expect(page).toHaveURL(/\/touchcore\/apps\/hero-trials\/$/);
  await noHorizontalOverflow(page);

  await page.getByRole('button', {name: 'Move right'}).click();
  await page.getByRole('button', {name: 'Move up'}).click();
  await expect(page.locator('#message')).toHaveText('Moon rune recovered. Your mana grows.');
  await expect(page.locator('#runes')).toHaveText('1 / 2 runes');
  await page.locator('#undo').click();
  await expect(page.locator('#runes')).toHaveText('0 / 2 runes');
  await expect(page.locator('#message')).toHaveText('You move one tile closer to the portal.');
  await page.locator('#undo').click();

  await page.locator('#board').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#message')).toHaveText('Moon rune recovered. Your mana grows.');
  await expect(page.locator('#runes')).toHaveText('1 / 2 runes');
  const checkpoint = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).events, 'touchcore.hero-trials.events.v2');
  expect(checkpoint).toEqual([{type: 'MOVE', payload: {direction: 'right'}}, {type: 'MOVE', payload: {direction: 'up'}}]);

  await page.getByRole('navigation', {name: 'TouchCore navigation'}).getByRole('link', {name: 'Overview'}).click();
  await expect(page).toHaveURL(/\/touchcore\/$/);
  await expect(page.getByRole('region', {name: 'First run · two minutes'})).toBeVisible();
  await page.getByRole('link', {name: 'Open Hero Trials'}).click();
  await expect(page.locator('#runes')).toHaveText('1 / 2 runes');
});

test('Science Playground: landing → app first actions and undo → back to landing', async ({page}) => {
  await page.setViewportSize(mobile);
  await page.goto(landing);
  await page.getByRole('link', {name: 'Open Science Playground'}).click();
  await expect(page).toHaveURL(/\/touchcore\/apps\/science-playground\/$/);
  await noHorizontalOverflow(page);

  await page.getByRole('button', {name: 'Move farther →'}).click();
  await page.getByRole('button', {name: 'Record measurement'}).click();
  await expect(page.locator('#message')).toHaveText('Recorded measurement 1: signal 0.25 at source mass 5.0, probe distance 4.5.');
  await expect(page.locator('#logbody tr')).toHaveCount(1);
  await page.getByRole('button', {name: '↶ Undo experiment'}).click();
  await expect(page.locator('#logbody')).toHaveText('No measurements recorded yet.');

  await page.getByRole('navigation', {name: 'TouchCore navigation'}).getByRole('link', {name: 'Overview'}).click();
  await expect(page).toHaveURL(/\/touchcore\/$/);
  await expect(page.getByRole('region', {name: 'First run · two minutes'})).toBeVisible();
});

test('the landing page, quickstart links and Midnight Drill route still work offline', async ({page, context}) => {
  await page.goto(landing);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole('region', {name: 'First run · two minutes'})).toBeVisible();
    await expect(page.locator('#overview-proof-mount button').first()).toBeVisible();
    for (const path of ['core/engine.js', 'apps/hero-trials/game.js', 'apps/science-playground/lab.js']) {
      const status = await page.evaluate(async url => (await fetch(url)).status, path);
      expect(status, path).toBe(200);
    }
    await page.getByRole('link', {name: 'Open Hero Trials'}).click();
    await page.getByRole('button', {name: 'Move right'}).click();
    await expect(page.locator('#message')).toHaveText('You move one tile closer to the portal.');
    // Follow in-page links: Chromium's offline emulation blocks browser-initiated
    // page.goto before the service worker can answer, unlike a real link click.
    await page.getByRole('navigation', {name: 'TouchCore navigation'}).getByRole('link', {name: 'Overview'}).click();
    await page.getByRole('link', {name: 'Overnight calibration · Science Lab ↗'}).click();
    await expect(page).toHaveURL(/\/touchcore\/apps\/science-playground\/#midnight-drill$/);
    await expect(page.locator('details[data-drill]')).toHaveAttribute('open', '');
  } finally {
    await context.setOffline(false);
  }
});