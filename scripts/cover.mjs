// Renders a clean 1200x800 view of each trail and saves it as public/trails/<id>/cover.jpg.
// Safety: a cover is only overwritten when public/trails/<id>/.cover-generated exists and its sha256 matches the
// current cover.jpg (i.e. the file is still one this script / the placeholder script made). A cover you supplied
// yourself has no matching hash and is never touched. Delete .cover-generated to opt out for good.
//
// docker compose up -d dev && docker compose run --rm -v ./public/trails:/work/public/trails shots sh -c \
//   "npm install --no-save --no-package-lock @playwright/test@1.49.1 >/dev/null 2>&1; node scripts/cover.mjs"
// Env: COVER_VIEW=5 picks the viewpoint (default 5, the clearing with light shafts).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/birding-trails/';
const VIEW = process.env.COVER_VIEW || '5';
const trailsDir = path.resolve('src/trails');
const outDir = path.resolve('public/trails');
const ids = fs.readdirSync(trailsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
for (const id of ids) {
  const dir = path.join(outDir, id);
  const cover = path.join(dir, 'cover.jpg');
  const marker = path.join(dir, '.cover-generated');
  if (fs.existsSync(cover)) {
    let ok = false;
    try { ok = JSON.parse(fs.readFileSync(marker, 'utf8')).sha256 === sha(cover); } catch { /* no marker */ }
    if (!ok) { console.log(`skip ${id}: cover.jpg is not a generated file`); continue; }
  }
  const page = await (await browser.newContext({ viewport: { width: 1200, height: 800 } })).newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${id}?view=${VIEW}&clean=1`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__sceneReady === true && window.__galleryReady === true, null, { timeout: 180000 });
  await page.waitForTimeout(1000);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: cover, type: 'jpeg', quality: 90, timeout: 300000 });
  fs.writeFileSync(marker, JSON.stringify({ sha256: sha(cover) }) + '\n');
  console.log('cover', path.relative(process.cwd(), cover));
  await page.close();
}
await browser.close();
