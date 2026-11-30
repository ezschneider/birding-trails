// Captures the "enter the map" dive at fixed progress values and proves the image -> canvas swap is seamless.
//   shots/transition-{0,33,66,100}.png   canvas at dive progress 0 / 0.33 / 0.66 / 1 (1440x900)
//   shots/topo-check.png                 [topo.webp | canvas at progress 0 | amplified difference]
// Needs public/trails/<id>/topo.webp (scripts/topo.mjs) and the dev server:
//   docker compose up -d dev && docker compose run --rm -v ./public/trails:/work/public/trails:ro shots sh -c \
//     "npm i --no-save --no-package-lock @playwright/test@1.49.1 sharp@0.33.5 >/dev/null 2>&1; node scripts/transition-shots.mjs"
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';
import sharp from 'sharp';

const BASE_URL = defaultBaseUrl();
const ID = process.env.ID || 'atlantic-forest';
const VW = 1440, VH = 900;
const browser = await launchBrowser();
const page = await (await browser.newContext({ viewport: { width: VW, height: VH } })).newPage();
page.on('pageerror', (e) => console.error('pageerror:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
fs.mkdirSync('shots', { recursive: true });

for (let i = 0; i < 30; i++) {
  try { await page.goto(`${BASE_URL}#/${ID}?transition=0&cover=0&quality=high&dynres=0`, { waitUntil: 'load', timeout: 90000 }); break; } catch { await new Promise((r) => setTimeout(r, 2000)); }
}
await page.waitForFunction(() => window.__transitionReady === true, null, { timeout: 240000 });
const frame = async (p) => {
  await page.evaluate((v) => window.__dive.set(v), p);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(300);
  return page.screenshot({ type: 'png', timeout: 300000 });
};
const canvas0 = await frame(0);
fs.writeFileSync('shots/transition-0.png', canvas0);
for (const [p, name] of [[0.2, 20], [0.33, 33], [0.4, 40], [0.5, 50], [0.66, 66], [0.8, 80], [1, 100]]) {
  fs.writeFileSync(`shots/transition-${name}.png`, await frame(p));
  console.log(`shots/transition-${name}.png`);
}

// Seamless-swap check: topo.webp shown with object-fit: cover in the viewport vs the canvas at progress 0.
const webp = path.resolve('shots', `topo-raw-${ID}.png`); // the render without trail layer / furniture
const asRgb = (buf) => sharp(buf).removeAlpha().raw().toBuffer();
const img = await sharp(webp).resize(VW, VH, { fit: 'cover' }).removeAlpha().png().toBuffer();
const [a, b] = await Promise.all([asRgb(img), asRgb(canvas0)]);
const diff = Buffer.alloc(a.length);
let sum = 0;
for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; diff[i] = Math.min(255, 255 - d * 4); }
const mean = sum / a.length;
const diffPng = await sharp(diff, { raw: { width: VW, height: VH, channels: 3 } }).png().toBuffer();
await sharp({ create: { width: VW * 3 + 40, height: VH, channels: 3, background: '#888' } })
  .composite([{ input: img, left: 0, top: 0 }, { input: canvas0, left: VW + 20, top: 0 }, { input: diffPng, left: VW * 2 + 40, top: 0 }])
  .png().toFile('shots/topo-check.png');
console.log(`shots/topo-check.png  mean abs diff ${mean.toFixed(2)} / 255 (north arrow and scale bar only exist in the image)`);
await browser.close();
await import('./contact-sheet.mjs'); // regenerate shots/transition-sheet.png from the fresh frames
