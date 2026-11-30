// Screenshots of fauna models: node scripts/fauna-shots.mjs <modelId> [angle,angle,...] [elevation] [dist] [trailId]
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/birding-trails/';
const [id, angles = "0,90", elevation = '12', dist = '1', trail = 'atlantic-forest', seed = '1', shift = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
fs.mkdirSync('shots/fauna', { recursive: true });
for (const a of angles.split(',')) {
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  const url = `${BASE_URL}#/${trail}?fauna=${id}&angle=${a}&elevation=${elevation}&dist=${dist}&seed=${seed}&shift=${shift}&clean=1&quality=low`;
  for (let i = 0; i < 30; i++) { try { await page.goto(url, { waitUntil: 'load', timeout: 90000 }); break; } catch { await new Promise((r) => setTimeout(r, 2000)); } }
  await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 180000 });
  const file = `shots/fauna/${id}-a${a}-e${elevation}-d${dist}-s${shift}.png`;
  await page.screenshot({ path: file, timeout: 300000 });
  console.log(file);
  await page.close();
}
await browser.close();
