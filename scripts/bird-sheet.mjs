// Renders every decor bird rig large (perched) and at its real size, for visual checks: shots/birds.png
import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1200, height: 520 }, deviceScaleFactor: 2 });
await page.goto(defaultBaseUrl(), { waitUntil: 'load' });
await page.waitForSelector('.hero');
await page.evaluate(async (base) => {
  const { createBird, SPECIES } = await import(base + 'src/ui/decor/birds.js');
  document.body.innerHTML = '';
  document.body.className = 'is-home';
  const wrap = document.createElement('div');
  wrap.className = 'home';
  wrap.style.cssText = 'display:grid;grid-template-columns:repeat(4,300px);gap:24px;padding:24px;background:#F2EEE4';
  for (const key of Object.keys(SPECIES)) {
    for (const [w, pose] of [[280, 'fold'], [64, 'fold'], [64, 'up'], [64, 'mid']]) {
      const cell = document.createElement('div');
      cell.style.cssText = 'position:relative;height:' + (w * 0.8 + 20) + 'px;margin-left:' + w * 0.5 + 'px;';
      const b = createBird(key, w);
      b.el.style.position = 'absolute'; b.el.style.left = '0'; b.el.style.top = w * 0.8 * 0.9 + 'px';
      if (pose !== 'fold') { b.wings.fold.style.opacity = 0; b.wings[pose].style.opacity = 1; }
      cell.appendChild(b.el);
      if (w === 280 || pose === 'fold') wrap.appendChild(cell); else wrap.appendChild(cell);
    }
  }
  document.body.appendChild(wrap);
}, defaultBaseUrl());
await page.addStyleTag({ content: '.decor-bird .w-up,.decor-bird .w-mid,.decor-bird .w-down{opacity:0}' });
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/birds.png', fullPage: true });
await browser.close();
