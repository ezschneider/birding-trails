import * as THREE from 'three';

const QUALITY_KEY = 'birding-trails.quality';
/** Quality levels, best first. */
export const QUALITIES = ['high', 'medium', 'low'];
/** Upper bound of the renderer pixel ratio per quality level (also capped by devicePixelRatio). */
export const PIXEL_RATIO = { high: 2, medium: 1.25, low: 1 };
/** Camera far plane per quality level (the sky dome has a 400 m radius, so it must stay above that). */
export const CAMERA_FAR = { high: 600, medium: 520, low: 450 };
/** Lowest pixel ratio dynamic resolution will go to. */
export const MIN_PIXEL_RATIO = 0.6;

/** @returns {'high'|'medium'|'low'|null} persisted quality level, or null when the visitor never chose / was never probed. */
export function getStoredQuality() {
  try {
    const q = localStorage.getItem(QUALITY_KEY);
    if (QUALITIES.includes(q)) return q;
  } catch { /* storage unavailable */ }
  return null;
}

/** @returns {'high'|'medium'|'low'} persisted quality level (default 'high'). */
export function getQuality() { return getStoredQuality() ?? 'high'; }

/** @param {'high'|'medium'|'low'} q */
export function saveQuality(q) {
  try { localStorage.setItem(QUALITY_KEY, q); } catch { /* storage unavailable */ }
}

/** @returns {string} unmasked GPU renderer string, or '' when unavailable. */
function gpuString() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const s = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return s;
  } catch { return ''; }
}

/**
 * Static device heuristic: 0 = low, 1 = medium, 2 = high.
 * Uses touch/mobile, device memory, core count and the GPU renderer string.
 * @returns {number}
 */
export function heuristicScore() {
  const nav = navigator;
  const touch = (nav.maxTouchPoints || 0) > 0 && window.matchMedia?.('(pointer: coarse)').matches;
  const mobile = /Android|iPhone|iPad|Mobile/i.test(nav.userAgent || '') || touch;
  const mem = nav.deviceMemory || 8;
  const cores = nav.hardwareConcurrency || 4;
  const gpu = gpuString();
  let score = 2;
  if (mobile) score = 1;
  if (mem <= 2 || cores <= 2) score = 0;
  else if ((mem <= 4 || cores <= 4) && score > 1) score = 1;
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) score = 0;
  else if (/Intel.*(HD|UHD|Iris)|Mali-[0-9]|Adreno \(?[1-5][0-9]{2}\b|PowerVR/i.test(gpu) && score > 1) score = 1;
  return score;
}

/**
 * Short GPU probe: draws a throwaway lit scene for `ms` milliseconds and returns the average frame time.
 * @param {number} [ms=2000]
 * @returns {Promise<number>} average frame time in milliseconds (Infinity when WebGL fails)
 */
export function probeFrameTime(ms = 2000) {
  return new Promise((resolve) => {
    let r;
    try { r = new THREE.WebGLRenderer({ antialias: false }); } catch { resolve(Infinity); return; }
    r.setSize(960, 540, false);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(60, 960 / 540, 0.1, 100);
    cam.position.set(0, 2, 8);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 8, 5);
    scene.add(sun);
    const geo = new THREE.IcosahedronGeometry(0.4, 3);
    const mat = new THREE.MeshStandardMaterial({ color: 0x66aa66, roughness: 0.8 });
    const spheres = new THREE.InstancedMesh(geo, mat, 400);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 400; i++) { m.setPosition((i % 20) - 10, Math.floor(i / 20) * 0.5 - 4, -(i % 7) * 2); spheres.setMatrixAt(i, m); }
    scene.add(spheres);
    let n = 0, t0 = 0, raf = 0;
    const tick = (now) => {
      if (!t0) t0 = now; // the first frame includes shader compilation
      else n++;
      r.render(scene, cam);
      if (n === 0 || now - t0 < ms) { raf = requestAnimationFrame(tick); return; }
      cancelAnimationFrame(raf);
      geo.dispose(); mat.dispose(); r.dispose();
      r.forceContextLoss();
      resolve((now - t0) / Math.max(1, n));
    };
    raf = requestAnimationFrame(tick);
  });
}

/**
 * Chooses the quality level for this visit. Order: explicit override (e.g. `?quality=`, not persisted),
 * persisted choice, automatic detection (heuristics + 2 s fps probe, persisted). Automation (navigator.webdriver) gets 'high'.
 * @param {string|null} [forced] explicit level
 * @returns {Promise<'high'|'medium'|'low'>}
 */
export async function resolveQuality(forced = null) {
  if (QUALITIES.includes(forced)) return /** @type {any} */ (forced);
  const stored = getStoredQuality();
  if (stored) return stored;
  if (navigator.webdriver) return 'high';
  let score = heuristicScore();
  if (score > 0) {
    const ms = await probeFrameTime(2000);
    if (ms > 30) score = 0; else if (ms > 20) score = Math.min(score, 1);
  }
  const q = QUALITIES[2 - score];
  saveQuality(q);
  return q;
}

/**
 * Creates the WebGL renderer and the single requestAnimationFrame loop, with dynamic resolution
 * (pixel ratio follows a smoothed frame time towards ~60 fps; allocation-free per frame).
 * @param {HTMLElement} container
 * @param {{quality?: 'high'|'medium'|'low', dynamicResolution?: boolean}} [opts]
 * @returns {{
 *  renderer: THREE.WebGLRenderer,
 *  canvas: HTMLCanvasElement,
 *  quality: string,
 *  pixelRatio: number,
 *  frameMs: number,
 *  setQuality: (q: string) => void,
 *  addUpdate: (fn: (dt:number, elapsed:number) => void) => void,
 *  removeUpdate: (fn: Function) => void,
 *  setView: (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void,
 *  start: () => void,
 *  stop: () => void,
 *  dispose: () => void
 * }} frameMs: last raw frame time (unclamped); pixelRatio: current effective ratio
 */
export function createRenderer(container, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'scene';
  container.appendChild(canvas);

  let quality = QUALITIES.includes(opts.quality) ? opts.quality : getQuality();
  const dynamic = opts.dynamicResolution !== false;
  /** @type {Function[]} */
  const updates = [];
  let scene = null;
  let camera = null;
  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let running = false;
  let frameMs = 16.7;

  // Dynamic resolution state.
  let ratio = 1;        // current effective pixel ratio
  let smooth = 16.7;    // EMA of the frame time (ms)
  let evalAcc = 0;      // seconds since the last evaluation
  let goodFor = 0;      // seconds the frame time has been comfortably under budget
  let upHold = 4;       // seconds of headroom required before raising the ratio (grows after a failed raise)
  let sinceRaise = 99;  // seconds since the last raise
  let warm = 0;         // seconds of running; the first ones include shader compilation

  const ratioCap = () => Math.min(window.devicePixelRatio || 1, PIXEL_RATIO[quality]);
  function applySize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  }
  function resize() {
    const cap = ratioCap();
    if (ratio > cap || !dynamic) ratio = cap;
    ratio = Math.max(Math.min(MIN_PIXEL_RATIO, cap), ratio);
    applySize();
  }
  ratio = ratioCap();
  window.addEventListener('resize', resize);
  resize();

  /** Runs every 0.5 s: lowers the ratio quickly when slow, raises it slowly when there is sustained headroom. */
  function adapt() {
    const cap = ratioCap(), min = Math.min(MIN_PIXEL_RATIO, cap);
    if (smooth > 19.5 && ratio > min) {
      // Slower than ~51 fps: drop proportionally to the overshoot (pixel cost is roughly ~ ratio^2).
      const k = Math.max(0.8, Math.sqrt(16.7 / smooth));
      ratio = Math.max(min, Math.round(ratio * k * 20) / 20);
      if (sinceRaise < 10) upHold = Math.min(32, upHold * 2); // the last raise did not hold: be more patient
      goodFor = 0;
      applySize();
    } else if (smooth < 17.6 && ratio < cap) {
      goodFor += 0.5;
      if (goodFor >= upHold) {
        ratio = Math.min(cap, ratio + 0.1);
        goodFor = 0; sinceRaise = 0;
        applySize();
      }
    } else goodFor = 0;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const raw = now - last;
    frameMs = raw;
    const dt = Math.min(raw / 1000, 0.1);
    last = now;
    elapsed += dt;
    for (let i = 0; i < updates.length; i++) updates[i](dt, elapsed);
    if (scene && camera) renderer.render(scene, camera);
    warm += dt; sinceRaise += dt;
    if (dynamic && warm > 3 && !document.hidden) {
      smooth += (Math.min(raw, 100) - smooth) * 0.05;
      evalAcc += dt;
      if (evalAcc >= 0.5) { evalAcc = 0; adapt(); }
    }
  }

  return {
    renderer,
    canvas,
    get quality() { return quality; },
    get pixelRatio() { return ratio; },
    get frameMs() { return frameMs; },
    setQuality(q) { if (QUALITIES.includes(q)) { quality = q; saveQuality(q); resize(); } },
    addUpdate(fn) { updates.push(fn); },
    removeUpdate(fn) { const i = updates.indexOf(fn); if (i >= 0) updates.splice(i, 1); },
    setView(s, c) { scene = s; camera = c; resize(); },
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() { running = false; cancelAnimationFrame(raf); },
    dispose() {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      updates.length = 0;
      renderer.dispose();
      canvas.remove();
    },
  };
}
