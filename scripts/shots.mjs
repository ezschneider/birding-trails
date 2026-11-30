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
// Landing page: full-page shots at 390 / 768 / 1440 / 2560 px wide plus the trails section.
const stationsOnly = !!process.env.STATIONS_ONLY; // STATIONS_ONLY=1 skips the view shots
for (const w of [390, 768, 1440, 2560]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: w <= 768 ? 844 : w > 2000 ? 1440 : 900 }, reducedMotion: 'reduce' });
  const hp = await ctx.newPage();
  hp.on('pageerror', (e) => console.error('pageerror:', e.message));
  for (let i = 0; i < 30; i++) {
    try { await hp.goto(BASE_URL, { waitUntil: 'load', timeout: 90000 }); break; } catch { await new Promise((r) => setTimeout(r, 2000)); }
  }
  await hp.waitForSelector('.shot-img', { state: 'attached', timeout: 60000 });
  await hp.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; }));
  await hp.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 60000 });
  await hp.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  await hp.waitForTimeout(500);
  await hp.screenshot({ path: `shots/home-${w}.png`, fullPage: true, timeout: 300000 });
  console.log(`shots/home-${w}.png`);
  if (w === 1440) {
    await hp.locator('.trails').scrollIntoViewIfNeeded();
    await hp.locator('.trails').screenshot({ path: 'shots/home-trails.png', timeout: 300000 });
    console.log('shots/home-trails.png');
    await hp.locator('.shot-btn').first().click();
    await hp.waitForSelector('.po-img img[data-full="1"]', { timeout: 60000 });
    await hp.screenshot({ path: 'shots/home-overlay.png', timeout: 300000 });
    console.log('shots/home-overlay.png');
  }
  await ctx.close();
}
// Decor (ink branches + landing birds): three scroll positions and a landing frame sequence at 1440 px.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const dp = await ctx.newPage();
  dp.on('pageerror', (e) => console.error('pageerror:', e.message));
  fs.mkdirSync('shots/landing', { recursive: true });
  const load = async (progress) => {
    for (let i = 0; i < 30; i++) {
      try { await dp.goto(`${BASE_URL}#/?decorProgress=${progress}`, { waitUntil: 'load', timeout: 90000 }); break; } catch { await new Promise((r) => setTimeout(r, 2000)); }
    }
    await dp.reload({ waitUntil: 'load' });
    await dp.waitForSelector('.shot-img', { state: 'attached', timeout: 60000 });
    await dp.evaluate(() => document.querySelectorAll('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; }));
    await dp.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 60000 });
    await dp.waitForTimeout(900);
  };
  const scrollTo = async (sel, offset) => {
    await dp.evaluate(([q, o]) => { window.scrollTo(0, document.querySelector(q).getBoundingClientRect().top + window.scrollY - o); }, [sel, offset]);
    await dp.waitForTimeout(500);
  };
  await load(1);
  const spots = [['.trails', 120], ['.featured', 140], ['.about', 120]];
  for (const [i, [sel, off]] of spots.entries()) {
    await scrollTo(sel, off);
    await dp.screenshot({ path: `shots/home-scroll-${i + 1}.png`, timeout: 300000 });
    console.log(`shots/home-scroll-${i + 1}.png`);
  }
  // One landing (the saira beside "Encontros favoritos"), frozen at six progress steps.
  await scrollTo('.featured', 140);
  const steps = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
  for (const [i, p] of steps.entries()) {
    await dp.evaluate((v) => window.__decorSeek(v), p);
    await dp.waitForTimeout(250);
    const file = `shots/landing/frame-${String(i + 1).padStart(2, '0')}.png`;
    await dp.screenshot({ path: file, timeout: 300000 });
    console.log(file);
  }
  await ctx.close();
}
if (process.env.HOME_ONLY) { await browser.close(); process.exit(0); }
let page;
for (const id of ids) {
  fs.mkdirSync(path.join('shots', id), { recursive: true });
  for (let n = 1; n <= (stationsOnly ? 0 : 6); n++) {
    page = await open(`${BASE_URL}#/${id}?view=${n}`); // fresh page = full load
    await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 120000 });
    const file = `shots/${id}/view-${n}.png`;
    await page.screenshot({ path: file, timeout: 300000 });
    console.log(file);
    await page.close();
  }
}
// Photo stations: camera in front of each one, then the overlay (desktop + 390 px) and the notebook.
const ready = (p) => p.waitForFunction(() => window.__sceneReady === true && window.__galleryReady === true, null, { timeout: 180000 });
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
for (const id of ids) {
  const dir = path.join('shots', id);
  for (let n = 1; n <= 6; n++) {
    page = await open(`${BASE_URL}#/${id}?station=${n}&clean=1`);
    await ready(page);
    await page.screenshot({ path: `${dir}/station-${n}.png`, timeout: 300000 });
    console.log(`${dir}/station-${n}.png`);
    await page.close();
  }
  // Info card ("ficha") near station 1, desktop and 390 px.
  page = await open(`${BASE_URL}#/${id}?station=1`);
  await ready(page);
  await page.waitForSelector('.g-card.show', { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/card.png`, timeout: 300000 });
  console.log(`${dir}/card.png`);
  await page.close();
  page = await mobile.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${id}?station=1`, { waitUntil: 'load', timeout: 90000 });
  await ready(page);
  await page.waitForSelector('.g-card.show', { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/card-390.png`, timeout: 300000 });
  console.log(`${dir}/card-390.png`);
  await page.close();

  // Framed print of station 2 (portrait photo in the reference trail).
  page = await open(`${BASE_URL}#/${id}?station=2&open=1`);
  await ready(page);
  await page.waitForSelector('.po-img img[data-full="1"]', { timeout: 60000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/overlay-2.png`, timeout: 300000 });
  console.log(`${dir}/overlay-2.png`);
  await page.close();

  page = await open(`${BASE_URL}#/${id}?station=1&open=1`);
  await ready(page);
  await page.waitForSelector('.po-img img[data-full="1"]', { timeout: 60000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/overlay.png`, timeout: 300000 });
  console.log(`${dir}/overlay.png`);
  await page.close();

  page = await mobile.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${id}?station=1&open=1`, { waitUntil: 'load', timeout: 90000 });
  await ready(page);
  await page.waitForSelector('.po-img img[data-full="1"]', { timeout: 60000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/overlay-390.png`, timeout: 300000 });
  console.log(`${dir}/overlay-390.png`);
  await page.close();

  page = await open(`${BASE_URL}#/${id}?station=1&notebook=1`);
  await ready(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/notebook.png`, timeout: 300000 });
  console.log(`${dir}/notebook.png`);
  await page.close();
}
// Orbit shots around every modelled animal (set ORBIT=0 to skip): 6 azimuths, a low grazing shot and a high 3/4 shot.
// They expose floating or buried animals and perches that do not attach to a trunk.
if (process.env.ORBIT !== '0') {
  for (const id of ids) {
    for (let n = 1; n <= 6; n++) {
      page = await open(`${BASE_URL}#/${id}?station=${n}&orbit=0&orbitDist=3&orbitElev=8&clean=1`);
      await ready(page);
      const info = await page.evaluate((k) => ({ animal: window.__stations[k - 1].kind === 'animal', ground: window.__stations[k - 1].animal?.perch === 'ground' }), n);
      if (info.animal) {
        const dir = path.join('shots', id, `station-${n}-orbit`);
        fs.mkdirSync(dir, { recursive: true });
        const views = [0, 60, 120, 180, 240, 300].map((d) => [`az${d}`, { deg: d, dist: 3, elev: info.ground ? 14 : 4 }]);
        views.push(['low', { deg: 30, dist: 2.6, elev: -60 }], ['high', { deg: 30, dist: 3.4, elev: 45 }]);
        for (const [name, o] of views) {
          await page.evaluate((v) => window.__setOrbit(v), o);
          await page.waitForTimeout(700);
          await page.screenshot({ path: `${dir}/${name}.png`, timeout: 300000 });
          console.log(`${dir}/${name}.png`);
        }
      }
      await page.close();
    }
  }
}
await browser.close();
