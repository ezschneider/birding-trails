import * as THREE from 'three';

const QUALITY_KEY = 'birding-trails.quality';
const QUALITIES = ['high', 'medium', 'low'];
const PIXEL_RATIO = { high: 2, medium: 1.25, low: 1 };

/** @returns {'high'|'medium'|'low'} persisted quality level (default 'high'). */
export function getQuality() {
  try {
    const q = localStorage.getItem(QUALITY_KEY);
    if (QUALITIES.includes(q)) return q;
  } catch { /* storage unavailable */ }
  return 'high';
}

/** @param {'high'|'medium'|'low'} q */
export function saveQuality(q) {
  try { localStorage.setItem(QUALITY_KEY, q); } catch { /* storage unavailable */ }
}

/**
 * Creates the WebGL renderer and the single requestAnimationFrame loop.
 * @param {HTMLElement} container
 * @returns {{
 *  renderer: THREE.WebGLRenderer,
 *  canvas: HTMLCanvasElement,
 *  quality: string,
 *  setQuality: (q: string) => void,
 *  addUpdate: (fn: (dt:number, elapsed:number) => void) => void,
 *  removeUpdate: (fn: Function) => void,
 *  setView: (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void,
 *  start: () => void,
 *  stop: () => void,
 *  dispose: () => void
 * }}
 */
export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'scene';
  container.appendChild(canvas);

  let quality = getQuality();
  /** @type {Function[]} */
  const updates = [];
  let scene = null;
  let camera = null;
  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let running = false;

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO[quality]));
    renderer.setSize(w, h, false);
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  }
  window.addEventListener('resize', resize);
  resize();

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    elapsed += dt;
    for (let i = 0; i < updates.length; i++) updates[i](dt, elapsed);
    if (scene && camera) renderer.render(scene, camera);
  }

  return {
    renderer,
    canvas,
    get quality() { return quality; },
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
