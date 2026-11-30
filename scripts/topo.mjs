// Renders every trail as a paper topographic map (`#/<id>?topo=1`) and writes public/trails/<id>/topo.webp (2400x1500,
// quality ~80, north arrow + scale bar composited) and topo-path.json ({viewBox, path, stations, framing}). The framing
// is stored so the live canvas of the "enter the map" dive starts from the identical view. A furniture-free copy is
// kept at shots/topo-raw-<id>.png for scripts/transition-shots.mjs.
//
//   docker compose up -d dev && docker compose run --rm -v ./public/trails:/work/public/trails shots sh -c \
//     "npm i --no-save --no-package-lock @playwright/test@1.49.1 sharp@0.33.5 >/dev/null 2>&1; node scripts/topo.mjs"
// Optional env: ONLY=<trail id>, CONTOUR=<metres between contour lines>.
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';
import sharp from 'sharp';

const BASE_URL = defaultBaseUrl();
const W = 2400, H = 1500;
const ids = fs.readdirSync(path.resolve('src/trails'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  .filter((id) => !process.env.ONLY || id === process.env.ONLY);

const INK = '#16201A', PAPER = '#F2EEE4';
const FONT = 'font-family="Courier Prime, Courier New, DejaVu Sans Mono, monospace"';

/** North arrow (top right) and scale bar (bottom left): SVG composited over the render, clear of a 4:3 crop. */
function furniture(metresPerPixel) {
  const nice = [10, 20, 25, 50, 100, 200, 250, 500];
  const target = W * 0.13 * metresPerPixel;
  const len = nice.reduce((a, b) => (Math.abs(b - target) < Math.abs(a - target) ? b : a));
  const px = len / metresPerPixel;
  const x0 = 300, y0 = H - 170, h = 12;
  const seg = (i) => `<rect x="${x0 + (px / 4) * i}" y="${y0}" width="${px / 4}" height="${h}" fill="${i % 2 ? PAPER : INK}" stroke="${INK}" stroke-width="2"/>`;
  const label = (m, i) => `<text x="${x0 + (px / 4) * i}" y="${y0 - 14}" ${FONT} font-size="28" fill="${INK}" text-anchor="middle">${m}</text>`;
  const bar = [0, 1, 2, 3].map(seg).join('') + label('0', 0) + label(len / 2, 2) + label(`${len} m`, 4);
  const nx = W - 300, ny = 190;
  const north = `<g transform="translate(${nx} ${ny})">
    <circle r="62" fill="${PAPER}" fill-opacity="0.82" stroke="${INK}" stroke-width="2"/>
    <path d="M0 -50 L16 30 L0 16 Z" fill="${INK}"/><path d="M0 -50 L-16 30 L0 16 Z" fill="${PAPER}" stroke="${INK}" stroke-width="2"/>
    <text y="-76" ${FONT} font-size="34" font-weight="700" fill="${INK}" text-anchor="middle">N</text></g>`;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${bar}${north}</svg>`);
}

/**
 * The trail as a soft solid ink line plus the station dots (about 8 px radius once the card shows the image), from the same
 * polyline and camera as topo-path.json; the card's SVG overlay draws the crisp dashed line on top of it.
 */
function trailLayer({ path: d, stations }) {
  const dots = stations.map((s) => `<circle cx="${s.x}" cy="${s.y}" r="20" fill="#1F8A86" stroke="${PAPER}" stroke-width="6"/>`).join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path d="${d}" fill="none" stroke="${INK}" stroke-opacity="0.5" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg>`);
}

const browser = await launchBrowser();
fs.mkdirSync('shots', { recursive: true });
for (const id of ids) {
  const ctx = await browser.newContext({ viewport: { width: W / 2, height: H / 2 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text()); });
  const q = `topo=1&quality=high&dynres=0${process.env.CONTOUR ? `&contour=${process.env.CONTOUR}` : ''}`;
  for (let i = 0; i < 30; i++) {
    try { await page.goto(`${BASE_URL}#/${id}?${q}`, { waitUntil: 'load', timeout: 90000 }); break; } catch { await new Promise((r) => setTimeout(r, 2000)); }
  }
  await page.waitForFunction(() => window.__topoReady === true, null, { timeout: 240000 });
  await page.waitForTimeout(500);
  const layout = await page.evaluate(() => window.__topo);
  const raw = await page.screenshot({ type: 'png', timeout: 300000 });
  const rawMeta = await sharp(raw).metadata();
  if (rawMeta.width !== W || rawMeta.height !== H) throw new Error(`unexpected render size ${rawMeta.width}x${rawMeta.height}`);
  fs.writeFileSync(`shots/topo-raw-${id}.png`, raw);
  const outDir = path.resolve('public/trails', id);
  fs.mkdirSync(outDir, { recursive: true });
  await sharp(raw).composite([{ input: trailLayer(layout), top: 0, left: 0 }, { input: furniture(layout.metresPerPixel), top: 0, left: 0 }]).webp({ quality: 80, effort: 5 }).toFile(path.join(outDir, 'topo.webp'));
  const { framing, viewBox, path: d, stations } = layout;
  fs.writeFileSync(path.join(outDir, 'topo-path.json'), JSON.stringify({ viewBox, path: d, stations, framing }, null, 1) + '\n');
  console.log(`${id}: topo.webp ${(fs.statSync(path.join(outDir, 'topo.webp')).size / 1024) | 0} kB, ${stations.length} stations, ${layout.metresPerPixel.toFixed(3)} m/px`);
  await ctx.close();
}
await browser.close();
