import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';

/**
 * Procedural foliage texture atlas. Generated once at runtime (2D canvas, no asset files) into a
 * mipmapped, anisotropic sRGB texture with real alpha silhouettes (use with alphaTest, see
 * foliage-material.js).
 *
 * The texture is a value/shade mask (near-neutral, slightly warm/green) meant to be MULTIPLIED by the
 * geometry vertex colours, so the biome keeps control of the hue. Veins are lighter than the blade,
 * leaf edges and overlaps are darker.
 *
 * The 4x4 tile layout is fixed and independent of the resolution, so geometry generators can compute
 * UVs without owning an atlas instance (`atlas: {tile: 'oval'}`).
 * Tile convention: the leaf base is at the bottom of the tile and its tip at the top; `s` runs
 * left -> right across the width, `t` runs base -> tip.
 */

/**
 * @typedef {'solid'|'oval'|'ovalB'|'palmate'|'pinnate'|'strap'|'cluster0'|'cluster1'|'cluster2'|'clusterFine'|'twig'} TileName
 * solid: opaque white (used for bark/rachis vertices sharing the atlas material);
 * oval / ovalB: broad leaf (entire / toothed-pointed); palmate: fan-lobed (Cecropia-like);
 * pinnate: 4 pairs of leaflets along a rachis, repeats vertically (fern/palm frond chunk);
 * strap: long parallel-veined blade (bromeliad, heliconia); cluster0..2 / clusterFine: many small
 * overlapping leaves with gaps (canopy crown cards); twig: dry twig with litter leaves.
 */

/** @typedef {{u0:number, v0:number, u1:number, v1:number}} TileRect UV rectangle (v grows toward the tile bottom) */
/**
 * @typedef {object} AtlasRef geometry-side atlas selector
 * @property {TileName|TileName[]|string|string[]} [tile] tile name, or a list to pick from per card
 */

const GRID = 4;
const PAD = 0.02; // fraction of a tile kept as a UV gutter against mip bleeding
const NAMES = ['oval', 'ovalB', 'palmate', 'pinnate', 'strap', 'cluster0', 'cluster1', 'cluster2', 'clusterFine', 'twig', 'solid'];

/** @type {Record<string, TileRect>} */
const RECTS = {};
NAMES.forEach((n, i) => {
  const c = i % GRID, r = (i / GRID) | 0;
  RECTS[n] = { u0: (c + PAD) / GRID, u1: (c + 1 - PAD) / GRID, v0: (r + PAD) / GRID, v1: (r + 1 - PAD) / GRID };
});

/** Names of all atlas tiles. */
export const ATLAS_TILE_NAMES = NAMES.slice();

/**
 * UV rectangle of a tile (shared object, do not mutate).
 * @param {string} name
 * @returns {TileRect}
 */
export function tileRect(name) {
  const r = RECTS[name];
  if (!r) throw new Error(`leaf-atlas: unknown tile "${name}"`);
  return r;
}

/**
 * Resolves `atlas.tile` (string or list) to a rect, consuming one rng value only for lists.
 * @param {AtlasRef|undefined|null} atlas
 * @param {string} fallback tile used when `atlas.tile` is missing
 * @param {() => number} rng
 * @returns {TileRect}
 */
export function resolveTile(atlas, fallback, rng) {
  const t = atlas && atlas.tile !== undefined ? atlas.tile : fallback;
  if (Array.isArray(t)) return tileRect(t[Math.min(t.length - 1, Math.floor(rng() * t.length))]);
  return tileRect(t);
}

/** u for `s` in [0,1] across the tile width. */
export const tileU = (r, s) => r.u0 + (r.u1 - r.u0) * s;
/** v for `t` in [0,1] from the leaf base (tile bottom) to the tip (tile top). */
export const tileV = (r, t) => r.v1 - (r.v1 - r.v0) * t;

/**
 * @typedef {object} LeafAtlas
 * @property {THREE.Texture} texture sRGB, mipmapped, anisotropic, with alpha silhouettes
 * @property {number} size texture edge in pixels
 * @property {(name: string) => TileRect} tile same as {@link tileRect}
 * @property {() => void} dispose
 */

const QUALITY_SIZE = { high: 2048, medium: 1024, low: 512 };

/**
 * Generates the atlas. Takes roughly 20-60 ms; call once per trail and share the result.
 * Needs a 2D canvas (OffscreenCanvas or DOM).
 * @param {object} [o]
 * @param {'high'|'medium'|'low'} [o.quality='high'] 2048 / 1024 / 512 px
 * @param {number} [o.size] explicit edge in pixels (overrides quality)
 * @param {number} [o.seed=7]
 * @param {number} [o.anisotropy=8] clamped by the GPU
 * @returns {LeafAtlas}
 */
export function createLeafAtlas(o = {}) {
  const size = o.size ?? QUALITY_SIZE[o.quality || 'high'] ?? 2048;
  const T = size / GRID;
  const rng = mulberry32(o.seed ?? 7);
  const data = new Uint8Array(size * size * 4);
  const cv = makeCanvas(T, T);
  const ctx = cv.getContext('2d', { willReadFrequently: true });

  NAMES.forEach((name, i) => {
    ctx.clearRect(0, 0, T, T);
    ctx.save();
    DRAW[name](ctx, rng, T);
    ctx.restore();
    const img = ctx.getImageData(0, 0, T, T).data;
    bleed(img);
    const ox = (i % GRID) * T, oy = ((i / GRID) | 0) * T;
    for (let y = 0; y < T; y++) {
      data.set(img.subarray(y * T * 4, (y + 1) * T * 4), ((oy + y) * size + ox) * 4);
    }
  });

  // DataTexture (not CanvasTexture): the 2D canvas is premultiplied and would turn the colour of
  // transparent texels black, which darkens every alpha-tested edge through mip filtering.
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = o.anisotropy ?? 8;
  texture.flipY = false;
  texture.needsUpdate = true;
  return { texture, size, tile: tileRect, dispose() { texture.dispose(); } };
}

/** @private */
function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  throw new Error('leaf-atlas: no canvas available');
}

/** Fills RGB of (near) transparent texels with the mean opaque colour; keeps alpha. @private */
function bleed(px) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] > 200) { r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
  }
  if (!n) return;
  r = (r / n) | 0; g = (g / n) | 0; b = (b / n) | 0;
  for (let i = 0; i < px.length; i += 4) {
    const a = px[i + 3];
    if (a < 255) {
      const k = a / 255;
      px[i] = px[i] * k + r * (1 - k); px[i + 1] = px[i + 1] * k + g * (1 - k); px[i + 2] = px[i + 2] * k + b * (1 - k);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Drawing. Colours are value masks: v in ~[0.4, 1], hue offset h in [-1, 1] (yellow..blue-green).
// ---------------------------------------------------------------------------------------------

const clamp8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
/** @private */
function col(v, h = 0, a = 1) {
  return `rgba(${clamp8(v * (1 + 0.07 * h))},${clamp8(v)},${clamp8(v * (1 - 0.14 * h) * 0.88)},${a})`;
}

const PROFILES = {
  oval: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8),
  ovalPointed: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.9) * (t > 0.8 ? 1 - (t - 0.8) * 1.2 : 1),
  lanceolate: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 1.1),
  strap: (t) => (0.5 + 0.5 * Math.min(1, t * 8)) * Math.pow(t < 0.78 ? 1 : (1 - t) / 0.22, 0.8),
};

/**
 * One veined leaf. Local frame: base at the origin, tip toward -y, width along x.
 * @private
 */
function drawLeaf(ctx, rng, o) {
  const { len, wid } = o;
  const prof = o.prof || PROFILES.oval;
  const v = o.v ?? 0.85, h = o.h ?? 0;
  const N = 20, serr = o.serrate ?? 0;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const t = i / N, w = prof(t) * wid / 2 * (1 + (serr && i % 2 ? -serr : 0));
    ctx.lineTo(w, -t * len);
  }
  for (let i = N; i >= 0; i--) {
    const t = i / N, w = prof(t) * wid / 2 * (1 + (serr && i % 2 ? -serr : 0));
    ctx.lineTo(-w, -t * len);
  }
  ctx.closePath();
  const g = ctx.createLinearGradient(-wid / 2, 0, wid / 2, 0);
  g.addColorStop(0, col(v * 0.8, h));
  g.addColorStop(0.5, col(v * 1.02, h));
  g.addColorStop(1, col(v * 0.86, h));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  ctx.clip();
  // mottling
  for (let k = 0; k < 5; k++) {
    ctx.fillStyle = col(rng() < 0.5 ? v * 0.7 : v * 1.1, h + (rng() - 0.5), 0.12 + rng() * 0.1);
    ctx.beginPath();
    ctx.ellipse((rng() - 0.5) * wid * 0.7, -rng() * len, wid * (0.12 + rng() * 0.2), len * (0.06 + rng() * 0.12), rng() * 3, 0, 6.3);
    ctx.fill();
  }
  const lw = Math.max(0.6, wid * 0.014);
  const pairs = o.veins ?? 6;
  if (pairs > 0) {
    ctx.strokeStyle = col(Math.min(1, v * 1.25), h, 0.7);
    ctx.lineWidth = lw;
    for (let j = 0; j < pairs; j++) {
      const t = (j + 0.7) / (pairs + 0.5) * 0.9;
      const t2 = Math.min(0.97, t + 0.16);
      for (let side = -1; side <= 1; side += 2) {
        ctx.beginPath();
        ctx.moveTo(0, -t * len);
        ctx.quadraticCurveTo(side * prof(t2) * wid * 0.22, -(t + 0.05) * len, side * prof(t2) * wid * 0.46, -t2 * len);
        ctx.stroke();
      }
    }
  }
  // midrib: light line with a darker shadow side
  ctx.strokeStyle = col(v * 0.7, h, 0.5);
  ctx.lineWidth = lw * 2.4;
  ctx.beginPath(); ctx.moveTo(lw, 0); ctx.lineTo(lw, -len * 0.95); ctx.stroke();
  ctx.strokeStyle = col(Math.min(1, v * 1.3), h, 0.9);
  ctx.lineWidth = lw * 1.6;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.97); ctx.stroke();
  ctx.restore();
}

/** Draws a leaf at (x, y) pointing along `ang` (0 = up, clockwise positive). @private */
function leafAt(ctx, rng, x, y, ang, o) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  drawLeaf(ctx, rng, o);
  ctx.restore();
}

function tileOval(ctx, rng, T) {
  ctx.translate(T / 2, T * 0.985);
  drawLeaf(ctx, rng, { len: T * 0.97, wid: T * 0.96, prof: PROFILES.oval, v: 0.88, veins: 7 });
}

function tileOvalB(ctx, rng, T) {
  ctx.translate(T / 2, T * 0.985);
  drawLeaf(ctx, rng, { len: T * 0.97, wid: T * 0.9, prof: PROFILES.ovalPointed, v: 0.84, h: 0.4, veins: 8, serrate: 0.035 });
}

function tilePalmate(ctx, rng, T) {
  // Fan lobes drawn in a vertically stretched frame so the fan spans the whole tile.
  ctx.translate(T / 2, T * 0.985);
  ctx.scale(1, 1.8);
  const lobes = 9, fan = 2.7, L = T * 0.5;
  for (let i = 0; i < lobes; i++) {
    const a = (i / (lobes - 1) - 0.5) * fan;
    const len = L * (0.7 + 0.3 * Math.cos(a * 1.2));
    leafAt(ctx, rng, 0, 0, a, { len, wid: 2 * L * Math.sin(fan / lobes / 2) * 2.1, prof: PROFILES.lanceolate, v: 0.8 + rng() * 0.1, h: rng() - 0.5, veins: 4 });
  }
  // solid hub so the lobes join at the petiole
  ctx.fillStyle = col(0.85);
  ctx.beginPath(); ctx.ellipse(0, -L * 0.12, L * 0.3, L * 0.14, 0, 0, 6.3); ctx.fill();
}

function tilePinnate(ctx, rng, T) {
  // Four leaflet pairs along the rachis; the layout repeats when chunks are stacked vertically.
  const pairs = 4, period = T / pairs;
  ctx.fillStyle = col(0.6, 0, 1);
  ctx.fillRect(T / 2 - T * 0.012, 0, T * 0.024, T);
  for (let k = 0; k < pairs; k++) {
    const y = T * 0.97 - k * period;
    for (let side = -1; side <= 1; side += 2) {
      const ang = side * (1.15 + (rng() - 0.5) * 0.08);
      const len = T * 0.5 / Math.sin(1.15) * (0.92 + rng() * 0.1);
      leafAt(ctx, rng, T / 2, y, ang, { len, wid: period * 0.62, prof: PROFILES.lanceolate, v: 0.8 + rng() * 0.12, h: rng() - 0.5, veins: 0 });
    }
  }
}

function tileStrap(ctx, rng, T) {
  ctx.translate(T / 2, T * 0.99);
  drawLeaf(ctx, rng, { len: T * 0.98, wid: T * 0.94, prof: PROFILES.strap, v: 0.86, veins: 0 });
  // parallel veins and faint cross banding, clipped back to the silhouette
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = -8; i <= 8; i++) {
    ctx.strokeStyle = col(i % 2 ? 1 : 0.62, 0, 0.35);
    ctx.lineWidth = Math.max(0.7, T * 0.006);
    ctx.beginPath(); ctx.moveTo(i * T * 0.055, 0); ctx.lineTo(i * T * 0.03, -T * 0.98); ctx.stroke();
  }
  for (let k = 0; k < 7; k++) {
    ctx.fillStyle = col(0.7, 0.3, 0.1);
    ctx.fillRect(-T / 2, -rng() * T, T, T * 0.02);
  }
  ctx.restore();
}

/**
 * Cluster: many small leaves inside an irregular disc with holes.
 * @private
 */
function drawCluster(ctx, rng, T, o) {
  const R = T * 0.47;
  const holes = [];
  for (let i = 0; i < (o.holes ?? 4); i++) holes.push({ x: (rng() - 0.5) * R * 1.3, y: (rng() - 0.5) * R * 1.3, r: R * (0.08 + rng() * 0.12) });
  // draw back-to-front: far (dark) leaves first, nearer (light) leaves last
  const leaves = [];
  for (let i = 0; i < o.count; i++) {
    const a = rng() * 6.283, rr = R * Math.sqrt(rng()) * (0.7 + 0.3 * Math.sin(a * 3 + o.phase) * 0.5 + 0.15);
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.92;
    let hole = false;
    for (let k = 0; k < holes.length; k++) if (Math.hypot(x - holes[k].x, y - holes[k].y) < holes[k].r) { hole = true; break; }
    if (hole) continue;
    leaves.push({ x, y, depth: rng() });
  }
  leaves.sort((p, q) => p.depth - q.depth);
  ctx.translate(T / 2, T / 2);
  // keep every leaf inside the tile with transparent padding (no clipped straight edges, no mip bleed)
  const fit = Math.min(1, T * 0.44 / (R + o.size * 1.1));
  ctx.scale(fit, fit);
  for (const l of leaves) {
    const ang = o.radial ? Math.atan2(l.x, -l.y) + (rng() - 0.5) * 0.9 : rng() * 6.283;
    const s = o.size * (0.75 + rng() * 0.5);
    // centre leaves darker (self shadow), rim lighter
    const rim = Math.min(1, Math.hypot(l.x, l.y) / R);
    const v = (0.5 + 0.38 * l.depth) * (0.8 + 0.25 * rim);
    leafAt(ctx, rng, l.x, l.y + s * 0.5, ang, { len: s, wid: s * o.aspect, prof: o.prof, v, h: rng() - 0.5, veins: o.veins });
  }
  // twig skeleton behind: thin lines are drawn last, under nothing; kept subtle
  ctx.globalCompositeOperation = 'destination-over';
  ctx.strokeStyle = col(0.45, -0.5, 1);
  ctx.lineWidth = Math.max(1, T * 0.008);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo(0, R * 0.5);
    ctx.quadraticCurveTo((rng() - 0.5) * R, 0, (rng() - 0.5) * R * 1.6, -R * (0.4 + rng() * 0.5));
    ctx.stroke();
  }
}

const tileCluster0 = (ctx, rng, T) => drawCluster(ctx, rng, T, { count: 150, size: T * 0.21, aspect: 0.62, prof: PROFILES.oval, veins: 3, phase: 0 });
const tileCluster1 = (ctx, rng, T) => drawCluster(ctx, rng, T, { count: 110, size: T * 0.26, aspect: 0.3, prof: PROFILES.lanceolate, veins: 2, radial: true, phase: 2, holes: 5 });
const tileCluster2 = (ctx, rng, T) => drawCluster(ctx, rng, T, { count: 62, size: T * 0.3, aspect: 0.55, prof: PROFILES.ovalPointed, veins: 4, phase: 4, holes: 3 });
const tileClusterFine = (ctx, rng, T) => drawCluster(ctx, rng, T, { count: 260, size: T * 0.13, aspect: 0.32, prof: PROFILES.lanceolate, veins: 0, radial: true, phase: 1, holes: 6 });

function tileTwig(ctx, rng, T) {
  // dry leaves lying around a forked twig; value mask only, vertex colours supply the browns
  for (let i = 0; i < 6; i++) {
    leafAt(ctx, rng, T * (0.15 + rng() * 0.7), T * (0.2 + rng() * 0.7), rng() * 6.283,
      { len: T * (0.22 + rng() * 0.12), wid: T * 0.13, prof: PROFILES.ovalPointed, v: 0.5 + rng() * 0.35, h: 1, veins: 3 });
  }
  ctx.strokeStyle = col(0.55, 1, 1);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.5, T * 0.025);
  ctx.beginPath(); ctx.moveTo(T * 0.08, T * 0.9); ctx.quadraticCurveTo(T * 0.4, T * 0.55, T * 0.92, T * 0.15); ctx.stroke();
  ctx.lineWidth = Math.max(1, T * 0.014);
  ctx.beginPath(); ctx.moveTo(T * 0.4, T * 0.6); ctx.quadraticCurveTo(T * 0.5, T * 0.8, T * 0.62, T * 0.92); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(T * 0.65, T * 0.36); ctx.lineTo(T * 0.9, T * 0.5); ctx.stroke();
}

function tileSolid(ctx, rng, T) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, T, T);
}

/** @type {Record<string, (ctx: any, rng: () => number, T: number) => void>} */
const DRAW = {
  oval: tileOval, ovalB: tileOvalB, palmate: tilePalmate, pinnate: tilePinnate, strap: tileStrap,
  cluster0: tileCluster0, cluster1: tileCluster1, cluster2: tileCluster2, clusterFine: tileClusterFine,
  twig: tileTwig, solid: tileSolid,
};
