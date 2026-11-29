// Runs ?bench=1 for each quality level and prints window.__bench (fps under SwiftShader is meaningless; compare draw calls/triangles).
//   docker compose run --rm shots sh -c "npm i --no-save --no-package-lock @playwright/test@1.49.1 >/dev/null 2>&1; node scripts/bench.mjs"
import { chromium } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173/birding-trails/';
const ID = process.env.TRAIL || 'atlantic-forest';
const SECONDS = process.env.BENCH_SECONDS || '8';
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
});
for (const q of ['high', 'medium', 'low']) {
  const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  page.on('pageerror', (e) => console.error('pageerror:', e.message));
  await page.goto(`${BASE_URL}#/${ID}?bench=1&benchTime=${SECONDS}&quality=${q}&dynres=0`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__bench, null, { timeout: 570000, polling: 1000 });
  console.log(q, JSON.stringify(await page.evaluate(() => window.__bench)));
  await page.context().close();
}
await browser.close();
