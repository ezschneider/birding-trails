// Shared Chromium launcher for all Playwright scripts.
// - Inside Docker (/.dockerenv) or RENDER=swiftshader: software WebGL (SwiftShader). Slow, fps meaningless.
// - On the Windows/macOS/Linux host (default) or RENDER=gpu: hardware WebGL via ANGLE on the real GPU.
// Usage: import { launchBrowser, defaultBaseUrl } from './lib/browser.mjs';
import fs from 'node:fs';
import { chromium } from '@playwright/test';

export const inDocker = fs.existsSync('/.dockerenv');

/** @returns {'gpu'|'swiftshader'} */
export function renderMode() {
  const env = (process.env.RENDER || '').toLowerCase();
  if (env === 'gpu' || env === 'swiftshader') return env;
  return inDocker ? 'swiftshader' : 'gpu';
}

/** Dev server URL: the `dev` compose service from inside Docker, localhost from the host. */
export function defaultBaseUrl() {
  return process.env.BASE_URL || (inDocker ? 'http://dev:5173/birding-trails/' : 'http://localhost:5173/birding-trails/');
}

const GPU_ARGS = [
  '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl',
  process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=default',
  '--force_high_performance_gpu', // prefer the discrete GPU on hybrid laptops/desktops
];
const SWIFTSHADER_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'];

/** Launches Chromium with the right WebGL backend. Extra launch options are merged in. */
export async function launchBrowser(opts = {}) {
  const mode = renderMode();
  const args = [...(mode === 'gpu' ? GPU_ARGS : SWIFTSHADER_ARGS), ...(opts.args || [])];
  const browser = await chromium.launch({ ...opts, args });
  browser.renderMode = mode;
  return browser;
}

/** Returns the unmasked WebGL renderer string of a page (to confirm which GPU is used). */
export async function webglRenderer(page) {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return 'no webgl2';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
}
