// Behaviour tests (run against the dev server, e.g. `docker compose run --rm shots sh -c "npm i --no-save
// --no-package-lock @playwright/test@1.49.1 >/dev/null 2>&1; node scripts/test-tour.mjs"`):
//  1. keyboard flow: E opens the photo, Esc closes, Tab opens the notebook, focus is trapped, Esc closes.
//  2. guided tour on a touch device with ?tourSpeed=N: must stop at every station and reach the end.
//  3. screenshots of the touch UI and the menu at 390x844 (shots/hud-390.png, hud-menu-390.png).
import fs from 'node:fs';
import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';

const BASE_URL = defaultBaseUrl();
const ID = 'atlantic-forest';
const browser = await launchBrowser({
});
let failures = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failures++; };
const ready = (p) => p.waitForFunction(() => window.__sceneReady === true && window.__galleryReady === true, null, { timeout: 180000 });
fs.mkdirSync(`shots/${ID}`, { recursive: true });

// 1. Keyboard flow (debug station camera: no intro screen, no pointer lock needed).
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${ID}?station=1`, { waitUntil: 'load', timeout: 90000 });
  await ready(page);
  await page.waitForSelector('.g-prompt:not([hidden])', { timeout: 30000 });
  await page.keyboard.press('KeyE');
  await page.waitForSelector('.po[role="dialog"]');
  check(await page.evaluate(() => document.activeElement?.classList.contains('g-close')), 'E opens the photo; focus moves into the dialog');
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => !!document.activeElement?.closest('.po')), 'focus stays inside the photo dialog on Tab');
  await page.keyboard.press('Escape');
  check(await page.locator('.po').count() === 0, 'Esc closes the photo');
  check(await page.evaluate(() => !document.activeElement || document.activeElement === document.body), 'focus returned after closing');
  await page.keyboard.press('Tab');
  await page.waitForSelector('.nb[role="dialog"]');
  check(true, 'Tab opens the notebook');
  let trapped = true;
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    if (!(await page.evaluate(() => !!document.activeElement?.closest('.nb')))) trapped = false;
  }
  check(trapped, 'focus is trapped in the notebook over 9 Tabs');
  await page.keyboard.press('Escape');
  check(await page.locator('.nb').count() === 0, 'Esc closes the notebook');
  await page.close();
}

// 2 + 3. Touch device: UI shots, then the whole guided tour with time acceleration.
const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
{
  const page = await touch.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${ID}`, { waitUntil: 'load', timeout: 90000 });
  await ready(page);
  await page.waitForSelector('.g-walkhint', { timeout: 120000 });
  check(await page.locator('.overlay .btn').count() === 0, 'no click gate on touch either');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'shots/hud-390.png', timeout: 300000 });
  await page.click('.g-gear');
  await page.waitForSelector('.menu[role="dialog"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/hud-menu-390.png', timeout: 300000 });
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow at 390 px');
  await page.keyboard.press('Escape');
  check(await page.locator('.menu').count() === 0, 'Esc closes the menu');
  await page.close();
}
{
  const page = await touch.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${ID}?tourSpeed=12`, { waitUntil: 'load', timeout: 90000 });
  await ready(page); // the guided tour is the default on touch and starts by itself after the dive
  await page.waitForFunction(() => window.__tourLog?.includes('end'), null, { timeout: 600000, polling: 1000 });
  const log = await page.evaluate(() => window.__tourLog);
  console.log('tour stop order (station index, 0-based):', JSON.stringify(log));
  const stops = log.filter((v) => v !== 'end');
  check(new Set(stops).size === 6, 'tour stopped at all 6 stations');
  check(log[log.length - 1] === 'end', 'tour reached the end');
  await page.close();
}
await browser.close();
process.exit(failures ? 1 : 0);
