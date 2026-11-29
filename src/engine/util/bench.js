/**
 * Automatic benchmark recorder (`?bench=1`). Samples are written into preallocated typed arrays, so recording
 * allocates nothing per frame; the summary, overlay and `window.__bench` are built once at the end.
 * @param {{
 *  renderer: import('three').WebGLRenderer,
 *  duration: number,
 *  getInfo: () => {quality: string, pixelRatio: number},
 *  onDone?: (result: BenchResult) => void,
 *  root?: HTMLElement
 * }} o duration: seconds of recorded walk
 * @typedef {{avgFps:number, p99FrameMs:number, avgDrawCalls:number, maxDrawCalls:number, avgTriangles:number,
 *   maxTriangles:number, quality:string, pixelRatio:number, frames:number, seconds:number}} BenchResult
 * @returns {{update: (frameMs:number, dt:number) => void, readonly done: boolean, readonly progress: number}}
 */
export function createBench({ renderer, duration, getInfo, onDone, root = document.body }) {
  const CAP = 40000;
  const times = new Float32Array(CAP);
  const calls = new Uint32Array(CAP);
  const tris = new Uint32Array(CAP);
  const info = renderer.info.render;
  let n = 0, simTime = 0, warm = 1.0, done = false;

  function finish() {
    done = true;
    const ft = Array.from(times.subarray(0, n)).sort((a, b) => a - b);
    let sum = 0, cs = 0, ts = 0, cm = 0, tm = 0;
    for (let i = 0; i < n; i++) {
      sum += times[i]; cs += calls[i]; ts += tris[i];
      if (calls[i] > cm) cm = calls[i];
      if (tris[i] > tm) tm = tris[i];
    }
    const g = getInfo();
    /** @type {BenchResult} */
    const r = {
      avgFps: +(1000 / (sum / n)).toFixed(2),
      p99FrameMs: +ft[Math.min(n - 1, Math.floor(n * 0.99))].toFixed(2),
      avgDrawCalls: Math.round(cs / n), maxDrawCalls: cm,
      avgTriangles: Math.round(ts / n), maxTriangles: tm,
      quality: g.quality, pixelRatio: +g.pixelRatio.toFixed(2), frames: n, seconds: +simTime.toFixed(1),
    };
    window.__bench = r;
    const el = document.createElement('pre');
    el.className = 'bench-overlay';
    el.style.cssText = 'position:fixed;top:12px;left:12px;z-index:99;margin:0;padding:12px 16px;background:rgba(0,0,0,.8);color:#9f9;font:13px/1.5 monospace;border-radius:6px;pointer-events:none';
    el.textContent =
      `BENCH  quality=${r.quality}  resolution scale=${r.pixelRatio}\n` +
      `avg fps        ${r.avgFps}\n` +
      `p99 frame      ${r.p99FrameMs} ms\n` +
      `draw calls     avg ${r.avgDrawCalls}  max ${r.maxDrawCalls}\n` +
      `triangles      avg ${r.avgTriangles}  max ${r.maxTriangles}\n` +
      `frames         ${r.frames} in ${r.seconds} s`;
    root.appendChild(el);
    onDone?.(r);
  }

  return {
    get done() { return done; },
    get progress() { return Math.min(1, simTime / duration); },
    /** Call once per frame, before render: `renderer.info` still holds the previous frame. */
    update(frameMs, dt) {
      if (done) return;
      if (warm > 0) { warm -= dt; return; } // first frames include shader compilation
      if (n < CAP) { times[n] = frameMs; calls[n] = info.calls; tris[n] = info.triangles; n++; }
      simTime += dt;
      if (simTime >= duration || n >= CAP) finish();
    },
  };
}
