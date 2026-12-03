// Focused browser acceptance for the Midnight Drill entry links.
// Requires Playwright and a running app server:
//   npm start
//   npx playwright test tests/browser/touchcore-drill-entry.browser.cjs
const {test, expect} = require('@playwright/test');

const baseURL = process.env.TOUCHCORE_BASE_URL || 'http://127.0.0.1:8080';
const apps = [
  {
    id: 'hero-trials',
    path: '/touchcore/apps/hero-trials/',
    href: 'apps/hero-trials/#midnight-drill',
    action: '[data-move="right"]',
    storageKey: 'touchcore.hero-trials.events.v2'
  },
  {
    id: 'science-playground',
    path: '/touchcore/apps/science-playground/',
    href: 'apps/science-playground/#midnight-drill',
    action: '#far',
    storageKey: 'touchcore.science-playground.events.v3'
  }
];

test.use({viewport: {width: 390, height: 844}});

for (const app of apps) {
  test(`${app.id}: overview link opens the drill, focuses summary and preserves history`, async ({page}) => {
    await page.goto(baseURL + app.path);
    await page.locator(app.action).click();
    const liveBefore = await page.evaluate(key => localStorage.getItem(key), app.storageKey);
    const historyBefore = await page.locator('#history').textContent();

    // Ordinary loads must not open, scroll or steal focus.
    await expect(page.locator('details[data-drill]')).toHaveJSProperty('open', false);
    await expect(page.locator('details[data-drill] summary')).not.toBeFocused();

    await page.goto(baseURL + '/touchcore/');
    const link = page.locator(`a[href="${app.href}"]`);
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/#midnight-drill$/);
    const details = page.locator('details[data-drill]');
    const summary = details.locator('summary');
    await expect(details).toHaveJSProperty('open', true);
    await expect(summary).toBeFocused();
    await expect(summary).toBeInViewport();

    // Navigation alone must not alter the saved checkpoint or visible history.
    expect(await page.evaluate(key => localStorage.getItem(key), app.storageKey)).toBe(liveBefore);
    expect(await page.locator('#history').textContent()).toBe(historyBefore);

    // The drill runs only after an explicit action.
    await page.locator('[data-drill-run]').click();
    await expect(page.locator('[data-drill-status]')).toContainText('Drill passed');
    await expect(page.locator('[data-drill-live]')).toContainText('verified untouched');
    expect(await page.evaluate(key => localStorage.getItem(key), app.storageKey)).toBe(liveBefore);
    expect(await page.locator('#history').textContent()).toBe(historyBefore);
  });
}

test('equivalent hash navigation opens the drill without a reload', async ({page}) => {
  await page.goto(baseURL + '/touchcore/apps/hero-trials/');
  const details = page.locator('details[data-drill]');
  const summary = details.locator('summary');
  await expect(details).toHaveJSProperty('open', false);

  await page.evaluate(() => { window.location.hash = 'midnight-drill'; });
  await expect(details).toHaveJSProperty('open', true);
  await expect(summary).toBeFocused();
  await expect(summary).toBeInViewport();

  const stableControl = page.locator('[data-move="right"]');
  await stableControl.focus();
  await page.locator('details[data-drill]').evaluate(el => { el.open = false; });
  await page.evaluate(() => { window.location.hash = 'somewhere-else'; });
  await expect(details).toHaveJSProperty('open', false);
  await expect(stableControl).toBeFocused();
  await expect(summary).not.toBeFocused();
});