import * as THREE from 'three';

/**
 * Small generated textures for fauna skins (feathers, scales). Canvas based, built once per animal at load time.
 * All textures wrap (RepeatWrapping) and are mipmapped.
 */

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTexture(c, srgb) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Draws `fn(dx)` three times at dx = -W, 0, +W so features wrap seamlessly horizontally. */
function wrapX(W, fn) { fn(-W); fn(0); fn(W); }

/**
 * Overlapping feather scallops, grey-scale (multiplies the vertex colours). v runs from the tail towards the head,
 * the scallop tips point to lower v.
 * @param {() => number} rng
 * @param {{rows?: number, cols?: number, contrast?: number, size?: number}} [o]
 * @returns {THREE.CanvasTexture}
 */
export function featherTexture(rng, o = {}) {
  const S = o.size ?? 256, rows = o.rows ?? 8, cols = o.cols ?? 8, k = o.contrast ?? 1;
  const c = canvas(S, S), g = c.getContext('2d');
  g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, S, S);
  const w = S / cols, h = S / rows;
  for (let r = rows + 1; r >= -1; r--) {
    for (let i = -1; i <= cols; i++) {
      const x = (i + (r & 1) * 0.5) * w + (rng() - 0.5) * w * 0.12;
      const y = r * h;
      const grad = g.createLinearGradient(0, y, 0, y + h * 1.6);
      const hi = Math.round(255 - 18 * k * rng()), lo = Math.round(170 - 38 * k);
      grad.addColorStop(0, `rgb(${lo},${lo},${lo})`);
      grad.addColorStop(0.55, `rgb(${hi - 14},${hi - 14},${hi - 14})`);
      grad.addColorStop(1, `rgb(${hi},${hi},${hi})`);
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(x - w * 0.55, y - h * 0.3);
      g.lineTo(x - w * 0.55, y + h * 0.7);
      g.quadraticCurveTo(x - w * 0.5, y + h * 1.55, x, y + h * 1.6);
      g.quadraticCurveTo(x + w * 0.5, y + h * 1.55, x + w * 0.55, y + h * 0.7);
      g.lineTo(x + w * 0.55, y - h * 0.3);
      g.closePath();
      g.fill();
      g.strokeStyle = `rgba(20,20,20,${0.42 * k})`;
      g.lineWidth = Math.max(1, S / 180);
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.beginPath(); g.moveTo(x, y + h * 0.1); g.lineTo(x, y + h * 1.35); g.stroke();
    }
  }
  return toTexture(c, false);
}

/** Round scale beads, grey-scale multiplier: light cells with darker seams. @returns {THREE.CanvasTexture} */
export function beadTexture(rng, o = {}) {
  const S = o.size ?? 256, n = o.cells ?? 16, k = o.contrast ?? 1;
  const c = canvas(S, S), g = c.getContext('2d');
  g.fillStyle = `rgb(${Math.round(255 - 150 * k)},${Math.round(255 - 150 * k)},${Math.round(255 - 150 * k)})`; g.fillRect(0, 0, S, S);
  const cw = S / n;
  for (let r = -1; r <= n; r++) {
    for (let i = -1; i <= n; i++) {
      const x = (i + (r & 1) * 0.5 + 0.5) * cw, y = (r + 0.5) * cw * 0.9;
      const rr = cw * (0.5 + rng() * 0.06);
      const gr = g.createRadialGradient(x - rr * 0.25, y - rr * 0.3, rr * 0.1, x, y, rr);
      const v = 235 + rng() * 20;
      gr.addColorStop(0, `rgb(255,255,255)`);
      gr.addColorStop(0.6, `rgb(${v},${v},${v})`);
      gr.addColorStop(1, `rgb(${Math.round(255 - 120 * k)},${Math.round(255 - 120 * k)},${Math.round(255 - 120 * k)})`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
  }
  return toTexture(c, false);
}

const BLACK = '#14100e';
const CREAM = '#e9dcc2';

function dots(g, W, fn, count, rMin, rMax, rng, y0, y1, xRange, color) {
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const x = xRange[0] + rng() * (xRange[1] - xRange[0]);
    const y = y0 + rng() * (y1 - y0);
    const r = rMin + rng() * (rMax - rMin);
    wrapX(W, (dx) => { g.beginPath(); g.ellipse(x + dx, y, r * 1.15, r, 0, 0, Math.PI * 2); g.fill(); });
  }
}

/** Beaded overlay shared by the lizard skins (dark seams + soft highlights on the scales). */
function beadOverlay(g, W, H, cell, rng) {
  g.lineWidth = 1;
  for (let y = 0; y < H + cell; y += cell * 0.9) {
    const odd = Math.round(y / (cell * 0.9)) & 1;
    for (let x = -cell; x < W + cell; x += cell) {
      const cx = x + (odd ? cell * 0.5 : 0) + (rng() - 0.5) * 1.5, cy = y;
      g.strokeStyle = 'rgba(0,0,0,0.42)';
      g.beginPath(); g.arc(cx, cy, cell * 0.46, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.beginPath(); g.arc(cx - cell * 0.12, cy - cell * 0.14, cell * 0.18, 0, Math.PI * 2); g.fill();
    }
  }
}

/**
 * Teiu trunk/limb skin: black with cream transverse bands broken into beads, cream belly. u around the body
 * (0.25 = back, 0.75 = belly), v along it (tile = one band group).
 * @param {() => number} rng
 * @param {{base?: string, cream?: string, size?: number}} [o]
 * @returns {THREE.CanvasTexture}
 */
export function lizardBodyTexture(rng, o = {}) {
  const W = o.size ?? 512, H = Math.round(W / 2), cream = o.cream ?? CREAM, base = o.base ?? BLACK;
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // Belly: cream with soft edges.
  const grad = g.createLinearGradient(W * 0.56, 0, W * 0.94, 0);
  grad.addColorStop(0, base); grad.addColorStop(0.18, cream); grad.addColorStop(0.82, cream); grad.addColorStop(1, base);
  g.fillStyle = grad; g.fillRect(W * 0.56, 0, W * 0.38, H);
  // Transverse bands of beads: denser on the flanks (u ~ 0 and 0.5), sparse on the back (u ~ 0.25); bands wander.
  const bands = 3;
  for (let b = 0; b < bands; b++) {
    const th = H / bands;
    for (let pass = 0; pass < 2; pass++) {
      const yc = ((b + 0.5) / bands) * H + (pass ? th * 0.04 : -th * 0.04);
      for (const fx of [0, 0.5]) {
        for (let i = 0; i < 24; i++) {
          const x = (fx + (rng() - 0.5) * 0.36) * W, r = 1.8 + rng() * 2.6;
          const y = yc + Math.sin(x * 0.045 + b * 2) * 5 + (rng() - 0.5) * th * 0.5;
          g.fillStyle = rng() < 0.18 ? '#bfae90' : cream;
          wrapX(W, (dx) => { g.beginPath(); g.ellipse(x + dx, y, r * 1.2, r, 0, 0, Math.PI * 2); g.fill(); });
        }
      }
      for (let i = 0; i < 7; i++) {
        const x = (0.12 + rng() * 0.26) * W, r = 1.6 + rng() * 2.4;
        const y = yc + Math.sin(x * 0.045 + b * 2) * 5 + (rng() - 0.5) * th * 0.22;
        g.fillStyle = cream;
        g.beginPath(); g.ellipse(x, y, r * 1.2, r, 0, 0, Math.PI * 2); g.fill();
      }
    }
    dots(g, W, null, 10, 3, 6, rng, b * th, (b + 1) * th, [0.6 * W, 0.9 * W], '#3a312c');
  }
  // light speckle all over
  dots(g, W, null, 120, 0.8, 1.8, rng, 0, H, [0, W], 'rgba(233,220,194,0.55)');
  beadOverlay(g, W, H, W / 52, rng);
  return toTexture(c, true);
}

/** Banded tail skin: complete cream rings on black, belly lighter. @returns {THREE.CanvasTexture} */
export function lizardTailTexture(rng, o = {}) {
  const W = o.size ?? 256, H = W, cream = o.cream ?? CREAM, base = o.base ?? BLACK;
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  const bands = 2;
  for (let b = 0; b < bands; b++) {
    const yc = ((b + 0.5) / bands) * H, hw = H / bands * 0.12;
    for (let x = 0; x < W; x += 2) {
      const wob = Math.sin(x * 0.11 + b) * 2.5 + (rng() - 0.5) * 3;
      const dorsal = Math.abs(((x / W) % 1) - 0.25) < 0.2;
      if (dorsal && rng() < 0.35) continue;
      g.fillStyle = dorsal ? '#cfc2a6' : cream;
      g.fillRect(x, yc - hw + wob, 2.4, hw * 2);
    }
  }
  g.fillStyle = 'rgba(233,220,194,0.5)'; g.fillRect(W * 0.62, 0, W * 0.26, H);
  dots(g, W, null, 80, 1, 2.4, rng, 0, H, [0, W], 'rgba(233,220,194,0.5)');
  beadOverlay(g, W, H, W / 28, rng);
  return toTexture(c, true);
}

/**
 * Teiu head skin: black, cream upper lip with black vertical bars (lower half of the head), pink blush on the jowl.
 * Not repeated: v 0..1 runs back-of-head -> snout.
 * @returns {THREE.CanvasTexture}
 */
export function lizardHeadTexture(rng, o = {}) {
  const W = o.size ?? 512, H = W, cream = o.cream ?? CREAM, base = o.base ?? BLACK;
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // warm brown mottling on top
  dots(g, W, null, 90, 5, 16, rng, 0, H, [0, W], 'rgba(92,58,40,0.35)');
  // Lip bands: the rings' lower half (u 0.5..1) -> lips at u~0.52..0.66 and 0.84..0.98
  for (const [a, b, dir] of [[0.5, 0.66, 1], [0.84, 1.0, -1]]) {
    const x0 = a * W, x1 = b * W;
    const gr = g.createLinearGradient(dir > 0 ? x0 : x1, 0, dir > 0 ? x1 : x0, 0);
    gr.addColorStop(0, 'rgba(233,220,194,0)'); gr.addColorStop(0.1, '#dcc2ae'); gr.addColorStop(0.5, cream); gr.addColorStop(1, cream);
    g.fillStyle = gr;
    g.fillRect(x0, H * 0.18, x1 - x0, H * 0.82);
  }
  // bars on the lips
  g.fillStyle = BLACK;
  const barCount = 9;
  for (let i = 0; i < barCount; i++) {
    const y = H * (0.3 + (i / barCount) * 0.68) + (rng() - 0.5) * 6;
    for (const [a, b] of [[0.5, 0.68], [0.82, 1.0]]) g.fillRect(a * W, y, (b - a) * W, 11 + rng() * 6);
  }
  // pink blush behind the eye
  for (const cx of [0.58, 0.92]) {
    const gr = g.createRadialGradient(cx * W, H * 0.4, 2, cx * W, H * 0.4, W * 0.09);
    gr.addColorStop(0, 'rgba(224,160,140,0.75)'); gr.addColorStop(1, 'rgba(224,160,140,0)');
    g.fillStyle = gr; g.fillRect(cx * W - W * 0.1, H * 0.4 - W * 0.1, W * 0.2, W * 0.2);
  }
  dots(g, W, null, 60, 1.2, 3, rng, 0, H * 0.7, [0, W * 0.5], 'rgba(233,220,194,0.6)');
  beadOverlay(g, W, H, W / 70, rng);
  return toTexture(c, true);
}

/** Lower jaw skin: cream with black bars on the lip edge and mottled throat. @returns {THREE.CanvasTexture} */
export function lizardJawTexture(rng, o = {}) {
  const W = o.size ?? 512, H = Math.round(W / 2), cream = o.cream ?? CREAM;
  const c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#e4d6bd'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#d6b7a4';
  g.fillRect(0, 0, W, H * 0.25);
  // black bars on both lateral rims (u~0 and ~0.5)
  g.fillStyle = BLACK;
  for (const ux of [0.0, 0.5]) {
    for (let i = 0; i < 8; i++) {
      const y = H * (0.08 + i * 0.115) + (rng() - 0.5) * 4;
      wrapX(W, (dx) => g.fillRect(ux * W - W * 0.1 + dx, y, W * 0.2, 9 + rng() * 5));
    }
  }
  // mottled throat
  dots(g, W, null, 60, 2, 6, rng, H * 0.4, H, [0.62 * W, 0.9 * W], 'rgba(40,32,28,0.55)');
  g.fillStyle = cream;
  beadOverlay(g, W, H, W / 56, rng);
  return toTexture(c, true);
}
