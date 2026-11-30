// Trail HUD screenshots: shots/hud-1440.png (hint), hud-menu-1440.png (Esc menu), hud-card-1440.png, hud-390.png, hud-menu-390.png.
//   docker compose up -d dev && node scripts/hud-shots.mjs
import fs from 'node:fs';
import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';

const BASE_URL = defaultBaseUrl();
const ID = 'atlantic-forest';
const browser = await launchBrowser();
fs.mkdirSync('shots', { recursive: true });
const ready = (p) => p.waitForFunction(() => window.__sceneReady === true && window.__galleryReady === true, null, { timeout: 180000 });

for (const [name, ctxOpts, touch] of [
  ['1440', { viewport: { width: 1440, height: 900 } }, false],
  ['390', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, true],
]) {
  const ctx = await browser.newContext(ctxOpts);
  let page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${ID}?view=1${touch ? '&touch=1' : ''}`, { waitUntil: 'load', timeout: 90000 });
  await ready(page);
  await page.waitForSelector('.g-walkhint', { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `shots/hud-${name}.png`, timeout: 300000 });
  if (touch) await page.click('.g-gear'); else await page.keyboard.press('Escape');
  await page.waitForSelector('.menu[role="dialog"]');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `shots/hud-menu-${name}.png`, timeout: 300000 });
  await page.close();
  page = await ctx.newPage();
  await page.goto(`${BASE_URL}#/${ID}?station=1${touch ? '&touch=1' : ''}`, { waitUntil: 'load', timeout: 90000 });
  await ready(page);
  await page.waitForSelector('.g-card.show', { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `shots/hud-card-${name}.png`, timeout: 300000 });
  await page.close();
  await ctx.close();
}
await browser.close();
