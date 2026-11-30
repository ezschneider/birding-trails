// End-to-end check of "entrar no mapa": landing card click -> view transition -> dive -> intro overlay -> back to the card.
//   docker compose run --rm shots sh -c "npm i --no-save --no-package-lock @playwright/test@1.49.1 >/dev/null 2>&1; node scripts/test-dive.mjs"
import fs from 'node:fs';
import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';

const BASE_URL = defaultBaseUrl();
const browser = await launchBrowser();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
let failures = 0;
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failures++; };
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
fs.mkdirSync('shots', { recursive: true });
await page.goto(BASE_URL, { waitUntil: 'load', timeout: 90000 });
await page.waitForSelector('.map-plate img', { timeout: 60000 });
await page.locator('.trails').scrollIntoViewIfNeeded();
await page.locator('.specimen-enter').first().click();
await page.waitForFunction(() => window.__dive && window.__dive.state === 'flying', null, { timeout: 240000 });
check(true, 'dive started after the card click');
await page.waitForTimeout(900);
await page.screenshot({ path: 'shots/dive-mid.png' });
await page.waitForFunction(() => window.__dive.state === 'walk', null, { timeout: 60000 });
check(await page.locator('.map-stage').count() === 0, 'map stage removed after the dive');
await page.waitForSelector('.overlay:not(.hidden) .btn', { timeout: 10000 });
check(true, 'trail intro overlay shown at the trailhead');
await page.screenshot({ path: 'shots/dive-end.png' });
await page.getByRole('button', { name: /voltar/i }).first().click();
await page.waitForFunction(() => location.hash === '#/' || location.hash === '', null, { timeout: 60000 });
await page.waitForSelector('.map-plate img', { timeout: 60000 });
check(await page.locator('canvas.scene').count() === 0, 'back on the landing page, canvas gone');
check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
process.exit(failures ? 1 : 0);
