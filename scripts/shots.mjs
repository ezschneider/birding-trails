// Screenshots of the home screen and of every trail's fixed viewpoints.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/birding-trails/';
const trailsDir = path.resolve('src/trails');
const ids = fs.readdirSync(trailsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

async function open(url) {
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  for (let i = 0; i < 30; i++) {
    try { await page.goto(url, { waitUntil: 'load', timeout: 90000 }); return page; } catch { await new Promise((r) => setTimeout(r, 2000)); }
  }
  throw new Error('cannot reach ' + url);
}

fs.mkdirSync('shots', { recursive: true });
let page = await open(BASE_URL);
await page.waitForSelector('.trail-card img');
await page.waitForFunction(() => [...document.images].every((i) => i.complete));
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/home.png', timeout: 300000 });
await page.close();
console.log('shots/home.png');

for (const id of ids) {
  fs.mkdirSync(path.join('shots', id), { recursive: true });
  for (let n = 1; n <= 6; n++) {
    page = await open(`${BASE_URL}#/${id}?view=${n}`); // fresh page = full load
    await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 120000 });
    const file = `shots/${id}/view-${n}.png`;
    await page.screenshot({ path: file, timeout: 300000 });
    console.log(file);
    await page.close();
  }
}
await browser.close();
