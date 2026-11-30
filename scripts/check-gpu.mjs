// Prints which WebGL renderer Playwright gets (host: should be your GPU; Docker: SwiftShader).
//   node scripts/check-gpu.mjs
import { launchBrowser, webglRenderer, renderMode } from './lib/browser.mjs';
const browser = await launchBrowser();
const page = await browser.newPage();
await page.goto('about:blank');
console.log('mode:', renderMode(), '| renderer:', await webglRenderer(page));
await browser.close();
