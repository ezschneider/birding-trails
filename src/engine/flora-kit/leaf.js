import { MeshBuilder, toRng, toColor, frame } from './builder.js';
import { resolveTile, tileU, tileV } from './leaf-atlas.js';

/**
 * Leaf card shapes. Without `atlas` the geometry is a folded strip whose outline is modelled with
 * real vertices (solid colour). With `atlas: {tile}` it is a full-width folded textured quad whose
 * silhouette and veins come from the leaf atlas (use createFoliageMaterial, alphaTest).
 * Local frame: base at the origin, extends along +X, width along Z, upper face normal +Y,
 * droop toward -Y. Atlas geometry is single-sided (DoubleSide material); do not mirror it.
 */

/** @typedef {'oval'|'strap'|'paddle'|'blade'|'palmate'} LeafShape */

/**
 * @typedef {object} LeafParams
 * @property {LeafShape} [shape='oval']
 * @property {number} [length=1] metres
 * @property {number} [width=0.4] max width (oval/strap/paddle/blade); palmate derives lobe width from `fan`
 * @property {number} [segments=4] rows along the length
 * @property {number} [curl=0.15] droop at the tip as a fraction of length
 * @property {number} [fold=0.12] midrib V-fold as a fraction of width
 * @property {number} [lobes=7] palmate: lobe count
 * @property {number} [fan=2.4] palmate: total fan angle in radians
 * @property {import('./builder.js').ColorLike} [color=0x3f7a35] colour at the base
 * @property {import('./builder.js').ColorLike} [tipColor] colour at the tip (default = color)
 * @property {number} [wind0=0] aWindWeight at the base
 * @property {number} [wind1=1] aWindWeight at the tip
 * @property {number} [jitter=0.08] random colour brightness variation
 * @property {import('./leaf-atlas.js').AtlasRef} [atlas] textured cutout card; default tile by shape:
 *   oval -> 'oval', palmate -> 'palmate' (one fan card, `lobes` ignored), strap/blade/paddle -> 'strap'
 */

const DEFAULT_TILE = { oval: 'oval', palmate: 'palmate', strap: 'strap', blade: 'strap', paddle: 'oval' };

/** Width profiles: t in [0,1] along the leaf -> fraction of max width. */
const PROFILES = {
  oval: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8),
  strap: (t) => (0.55 + 0.45 * Math.min(1, t * 6)) * Math.pow(t < 0.72 ? 1 : (1 - t) / 0.28, 0.8),
  paddle: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.5),
  blade: (t) => (1 - t) * (0.35 + 0.65 * Math.min(1, t * 8)) + 0.0,
};

/**
 * Adds one leaf (or palmate fan) to `b` using its current matrix.
 * @param {MeshBuilder} b
 * @param {LeafParams} p
 * @param {() => number} rng
 */
export function addLeaf(b, p, rng) {
  const shape = p.shape || 'oval';
  if (shape === 'palmate' && p.atlas) {
    const len = p.length ?? 1, fan = Math.min(3, p.fan ?? 2.4);
    addStrip(b, { ...p, shape: 'oval', length: len, width: 2 * len * Math.sin(fan / 2) * 0.95, fold: p.fold ?? 0.08 }, rng,
      resolveTile(p.atlas, 'palmate', rng));
    return;
  }
  if (p.atlas) {
    addStrip(b, p, rng, resolveTile(p.atlas, DEFAULT_TILE[shape] || 'oval', rng));
    return;
  }
  if (shape === 'palmate') {
    const lobes = p.lobes || 7, fan = p.fan ?? 2.4, len = p.length ?? 1;
    const lobeW = 2 * len * Math.sin(fan / lobes / 2) * 1.05;
    for (let i = 0; i < lobes; i++) {
      const a = lobes === 1 ? 0 : (i / (lobes - 1) - 0.5) * fan;
      const lobeLen = len * (0.65 + 0.35 * Math.cos(a * 1.2));
      b.withMatrix(frame(0, 0, 0, a, 0, 0), () =>
        addStrip(b, { ...p, shape: 'oval', length: lobeLen, width: lobeW, segments: 3 }, rng));
    }
    return;
  }
  addStrip(b, p, rng);
}

/** @private */
function addStrip(b, p, rng, rect = null) {
  const prevCard = b.cardMode;
  b.cardMode = true;
  const len = p.length ?? 1, wid = p.width ?? 0.4;
  const seg = rect ? Math.min(3, p.segments || 3) : (p.segments || 4), curl = p.curl ?? 0.15, fold = p.fold ?? 0.12;
  const prof = rect ? () => 1 : (PROFILES[p.shape || 'oval'] || PROFILES.oval);
  const c0 = toColor(p.color ?? 0x3f7a35), c1 = toColor(p.tipColor ?? p.color ?? 0x3f7a35);
  const j = 1 + (rng() - 0.5) * 2 * (p.jitter ?? 0.08);
  c0.multiplyScalar(j); c1.multiplyScalar(j);
  const w0 = p.wind0 ?? 0, w1 = p.wind1 ?? 1;
  const col = c0.clone();
  let prev = null;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const hw = (wid / 2) * prof(t);
    const x = t * len;
    const y = -curl * len * t * t;
    const w = w0 + (w1 - w0) * t;
    col.copy(c0).lerp(c1, t);
    const l = b.vert(x, y + hw * fold, -hw, col, rect ? tileU(rect, 0) : 0, rect ? tileV(rect, t) : t, w, !!rect);
    const m = b.vert(x, y, 0, col, rect ? tileU(rect, 0.5) : 0.5, rect ? tileV(rect, t) : t, w, !!rect);
    const r = b.vert(x, y + hw * fold, hw, col, rect ? tileU(rect, 1) : 1, rect ? tileV(rect, t) : t, w, !!rect);
    if (prev) {
      b.quad(prev.l, prev.m, m, l);
      b.quad(prev.m, prev.r, r, m);
    }
    prev = { l, m, r };
  }
  b.cardMode = prevCard;
}

/**
 * Single leaf card geometry.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {LeafParams & {doubleSided?: boolean}} [params] doubleSided (default true) adds back faces
 * @returns {import('three').BufferGeometry}
 */
export function createLeaf(rngOrSeed, params = {}) {
  const rng = toRng(rngOrSeed);
  const b = new MeshBuilder();
  addLeaf(b, params, rng);
  return b.build({ mirrorCards: !params.atlas && params.doubleSided !== false });
}

