// Regression test: shadows must never pop off while the visitor walks (all shadows vanishing at once was caused by per-cell
// LOD/shadow decisions on huge flora cells). Walks the camera along the whole trail in small steps (debug hook window.__debug
// from engine/world.js, camera frozen via ?station=1) and, at every step, measures:
//  - casting triangles: triangles of visible, shadow-casting instanced meshes whose bounds lie within NEAR_M of the camera;
//  - shadow pixels: fraction of dark pixels (vs the median) in a ground region of a small screenshot.
// FAIL when casting triangles drop by more than DROP (default 35 %) between consecutive steps. The shadow-pixel fraction is
// reported only as a hint (fully shaded stretches have no contrast). Original note: when the count near the camera
// falls to ~0 while it was large, or when the shadow-pixel fraction collapses (< 25 % of the walk median while the previous
// step had > 1 %). Prints the per-step table (STEP_M metres apart) and PASS/FAIL.
//   docker compose up -d dev
//   docker compose run --rm shots sh -c "npm i --no-save --no-package-lock @playwright/test@1.49.1 >/dev/null 2>&1; node scripts/test-shadows.mjs"
// Env: BASE_URL, TRAIL (default atlantic-forest), STEP_M (default 8; ~25 s per step under SwiftShader), MAX_M (default whole trail), QUALITY (default high), NEAR_M (default 60),
// DROP (default 0.35).
import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';

const BASE_URL = defaultBaseUrl();
const ID = process.env.TRAIL || 'atlantic-forest';
const QUALITY = process.env.QUALITY || 'high';
const STEP_M = parseFloat(process.env.STEP_M || '8');
const NEAR_M = parseFloat(process.env.NEAR_M || '60');
const DROP = parseFloat(process.env.DROP || '0.35');
const browser = await launchBrowser({
});
const page = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage();
page.on('pageerror', (e) => console.error('pageerror:', e.message));
await page.goto(`${BASE_URL}#/${ID}?station=1&quality=${QUALITY}&dynres=0`, { waitUntil: 'load', timeout: 90000 });
await page.waitForFunction(() => window.__sceneReady === true && window.__debug, null, { timeout: 240000 });

const length = await page.evaluate(() => window.__debug.curve.getLength());
const maxM = Math.min(length, parseFloat(process.env.MAX_M || String(length)));

/** Moves the camera to arc length `m` looking along the trail; returns casting triangles near the camera. */
async function measure(m) {
  const stats = await page.evaluate(async ({ m, near }) => {
    const { scene, camera, controls, curve, groundAt } = window.__debug;
    const L = curve.getLength();
    const p = curve.getPointAt(Math.min(1, m / L)), a = curve.getPointAt(Math.min(1, (m + 6) / L));
    const y = groundAt(p.x, p.z) + 1.7;
    controls.setPose({ x: p.x, y, z: p.z }, { x: a.x, y: y - 0.9, z: a.z });
    for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
    let castTris = 0, castMeshes = 0, plainMeshes = 0;
    const cx = camera.position.x, cz = camera.position.z;
    scene.traverse((o) => {
      if (!o.isInstancedMesh || !o.geometry) return;
      for (let q = o; q; q = q.parent) if (!q.visible) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (!o.boundingSphere) o.computeBoundingSphere();
      const bs = o.boundingSphere;
      const dx = bs.center.x + o.parent.position.x - cx, dz = bs.center.z + o.parent.position.z - cz;
      if (Math.hypot(dx, dz) - bs.radius > near) return;
      const g = o.geometry, tri = (g.index ? g.index.count : g.attributes.position.count) / 3 * o.count;
      if (o.castShadow) { castTris += tri; castMeshes++; } else plainMeshes++;
    });
    return { castTris, castMeshes, plainMeshes };
  }, { m, near: NEAR_M });
  // Shadow pixels: dark fraction in the lower-middle ground region.
  const png = await page.screenshot({ clip: { x: 160, y: 200, width: 320, height: 150 }, timeout: 120000 });
  const frac = await page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data, lum = [];
    for (let i = 0; i < d.length; i += 16) lum.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]);
    const s = lum.slice().sort((x, y) => x - y), med = s[s.length >> 1];
    let dark = 0;
    for (const v of lum) if (v < med * 0.6) dark++;
    return dark / lum.length;
  }, png.toString('base64'));
  return { ...stats, shadowPx: frac };
}

const rows = [];
for (let m = 0; m <= maxM; m += STEP_M) rows.push({ m, ...(await measure(m)) });
await browser.close();

const med = rows.map((r) => r.shadowPx).sort((a, b) => a - b)[rows.length >> 1];
let failures = 0;
console.log('m\tcastTris\tcastMeshes\tplainMeshes\tshadowPx');
for (let i = 0; i < rows.length; i++) {
  const r = rows[i], prev = rows[i - 1];
  let bad = '', note = '';
  if (prev && prev.castTris > 2000 && r.castTris < prev.castTris * (1 - DROP)) bad += ' CAST-DROP';
  // Pixel contrast is only a hint: fully shaded stretches have no light/dark contrast and read ~0 even with shadows on.
  if (prev && prev.shadowPx > 0.01 && r.shadowPx < med * 0.25) note += ' (low shadow-pixel contrast: check visually)';
  if (bad) failures++;
  console.log(`${r.m}\t${r.castTris}\t${r.castMeshes}\t${r.plainMeshes}\t${r.shadowPx.toFixed(3)}${bad}${note}`);
}
console.log(failures ? `FAIL: ${failures} sudden shadow-caster drops` : 'PASS: shadow casters stay stable along the trail');
process.exit(failures ? 1 : 0);
