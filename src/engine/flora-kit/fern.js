import { MeshBuilder, toRng, toColor, frame, range, arcPath, addTube } from './builder.js';
import { addLeaf } from './leaf.js';
import { resolveTile, tileRect, tileU, tileV } from './leaf-atlas.js';

/**
 * @typedef {object} FrondParams
 * @property {number} [length=1.2] rachis length (m)
 * @property {number} [pitch=0.7] initial rise angle (rad) of the rachis
 * @property {number} [bend=1.4] total downward bend (rad) over the length (arch)
 * @property {number} [pinnaCount=14] pinnae pairs
 * @property {number} [pinnaLength=0.28] longest pinna (m); the profile tapers toward both ends
 * @property {number} [pinnaWidth=0.05] pinna width (m)
 * @property {number} [leafletPitch=0.15] pinna rise (rad) in its own frame; negative = hanging (palms)
 * @property {number} [sweep=0.6] angle (rad) the pinnae sweep toward the tip
 * @property {import('./builder.js').ColorLike} [color=0x2f6b2c] colour near the rachis
 * @property {import('./builder.js').ColorLike} [tipColor=0x5c9a3c]
 * @property {import('./builder.js').ColorLike} [rachisColor=0x5a6b30]
 * @property {number} [windBase=0] aWindWeight at the frond base (crown trunks pass >0)
 * @property {import('./leaf-atlas.js').AtlasRef & {pairsPerTile?: number}} [atlas] textured frond: instead of one strip per
 *   pinna the frond is a few curved ribbons textured with the 'pinnate' tile (leaflets, gaps and rachis in the
 *   texture); `pinnaLength` is the half width, `pinnaCount` only sets the ribbon count (pairsPerTile=4 pairs each).
 *   Material must be double-sided (createFoliageMaterial). Rachis tubes use the atlas 'solid' tile.
 */

/**
 * Adds a pinnate frond into `b` at its current matrix. Frond extends along +X.
 * Shared by createFern / createFernCrown / palm.js.
 * @param {MeshBuilder} b
 * @param {() => number} rng
 * @param {FrondParams} p
 */
export function addFrond(b, rng, p = {}) {
  const L = p.length ?? 1.2;
  const wb = p.windBase ?? 0;
  const lp = p.leafletPitch ?? 0.15, sweep = p.sweep ?? 0.6;
  const col = toColor(p.color ?? 0x2f6b2c), tip = toColor(p.tipColor ?? 0x5c9a3c);
  if (p.atlas) { addAtlasFrond(b, rng, p, col, tip); return; }
  const n = p.pinnaCount ?? 14;
  const path = arcPath(L, p.pitch ?? 0.7, p.bend ?? 1.4, n);
  const pts = [], radii = [];
  for (let i = 0; i <= n; i++) {
    pts.push({ x: path.x[i], y: path.y[i], z: 0 });
    radii.push(L * 0.012 * (1 - 0.7 * i / n) + 0.002);
  }
  addTube(b, pts, radii, {
    sides: 3, color0: p.rachisColor ?? 0x5a6b30, color1: p.rachisColor ?? 0x5a6b30,
    windFn: (q, t) => wb + (1 - wb) * t, capEnd: false,
  });
  const c = col.clone();
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const w = wb + (1 - wb) * t;
    const len = (p.pinnaLength ?? 0.28) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.7) * range(rng, 0.92, 1.08);
    if (len < 0.01) continue;
    c.copy(col).lerp(tip, t);
    for (let side = -1; side <= 1; side += 2) {
      const yaw = side * (Math.PI / 2 - sweep);
      b.withMatrix(frame(path.x[i], path.y[i], 0, 0, path.angle[i]), () =>
        b.withMatrix(frame(0, 0, 0, yaw, lp), () =>
          addLeaf(b, {
            shape: 'strap', length: len, width: p.pinnaWidth ?? 0.05, segments: 1, curl: 0.12, fold: 0.2,
            color: c, tipColor: tip, wind0: w, wind1: Math.min(1, w + 0.15), jitter: 0.06,
          }, rng)));
    }
  }
}

/** Textured frond: rachis tube + stacked ribbons mapped with the repeating 'pinnate' tile. @private */
function addAtlasFrond(b, rng, p, col, tip) {
  const L = p.length ?? 1.2, wb = p.windBase ?? 0;
  const lp = p.leafletPitch ?? 0.15;
  const rect = resolveTile(p.atlas, 'pinnate', rng);
  const per = p.atlas.pairsPerTile ?? 4;
  const chunks = Math.max(1, Math.round((p.pinnaCount ?? 14) / per));
  const steps = chunks * 2;
  const path = arcPath(L, p.pitch ?? 0.7, p.bend ?? 1.4, steps);
  const halfW = (p.pinnaLength ?? 0.28) * 0.95;
  // rachis: thin tube sampled at the ribbon rows, on the opaque tile
  const prevMap = b.uvRemap;
  b.uvRemap = tileRect('solid');
  const pts = [], radii = [];
  for (let i = 0; i <= steps; i++) {
    pts.push({ x: path.x[i], y: path.y[i], z: 0 });
    radii.push(L * 0.012 * (1 - 0.7 * i / steps) + 0.002);
  }
  addTube(b, pts, radii, {
    sides: 3, color0: p.rachisColor ?? 0x5a6b30, color1: p.rachisColor ?? 0x5a6b30,
    windFn: (q, t) => wb + (1 - wb) * t, capEnd: false,
  });
  b.uvRemap = prevMap;
  const prevCard = b.cardMode;
  b.cardMode = true;
  const c = col.clone();
  const cs = Math.cos(lp), sn = Math.sin(lp);
  for (let ch = 0; ch < chunks; ch++) {
    let prev = null;
    for (let r = 0; r <= 2; r++) {
      const i = ch * 2 + r, t = i / steps, tl = r / 2;
      const w = wb + (1 - wb) * t;
      const taper = Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.7);
      const hw = halfW * taper;
      const a = path.angle[i];
      const dz = hw * cs, dh = hw * sn;
      const px = path.x[i], py = path.y[i];
      c.copy(col).lerp(tip, t);
      const v = tileV(rect, tl);
      const l = b.vert(px - Math.sin(a) * dh, py + Math.cos(a) * dh, -dz, c, tileU(rect, 0), v, Math.min(1, w + 0.15), true);
      const m = b.vert(px, py, 0, c, tileU(rect, 0.5), v, w, true);
      const rr = b.vert(px - Math.sin(a) * dh, py + Math.cos(a) * dh, dz, c, tileU(rect, 1), v, Math.min(1, w + 0.15), true);
      if (prev) {
        b.quad(prev.l, prev.m, m, l);
        b.quad(prev.m, prev.r, rr, m);
      }
      prev = { l, m, r: rr };
    }
  }
  b.cardMode = prevCard;
}

/**
 * Single arching pinnate frond (ground fern leaf). Origin at the frond base.
 * aWindWeight: windBase at the base rising to 1 at the tip.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {FrondParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createFern(rngOrSeed, p = {}) {
  const b = new MeshBuilder();
  addFrond(b, toRng(rngOrSeed), p);
  return b.build({ mirrorCards: !p.atlas });
}

/**
 * @typedef {object} FernCrownParams
 * @property {number} [frondCount=9]
 * @property {number} [trunkHeight=0] 0 = ground fern clump; >0 = tree fern with a fibrous trunk
 * @property {number} [trunkRadius=0.12]
 * @property {number} [trunkLean=0.1] horizontal drift of the trunk top (m)
 * @property {[number, number]} [pitchRange=[1.0, 0.1]] rise of newest (centre) to oldest (outer) fronds
 * @property {import('./builder.js').ColorLike} [trunkColor=0x4a3a28]
 * @property {FrondParams} [frond] per-frond params; `length` is scaled 0.7..1 inside the crown
 */

/**
 * Crown of fronds, optionally on a trunk (tree fern). Origin at the ground below the trunk.
 * Trunk aWindWeight rises 0 -> 0.25; fronds start at 0.25 (tree fern) or 0 (ground fern).
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {FernCrownParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createFernCrown(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const n = p.frondCount ?? 9, H = p.trunkHeight ?? 0, R = p.trunkRadius ?? 0.12;
  const lean = p.trunkLean ?? 0.1;
  const [pNew, pOld] = p.pitchRange || [1.0, 0.1];
  const b = new MeshBuilder();
  const atlasOn = !!(p.frond && p.frond.atlas);
  if (atlasOn) b.uvRemap = tileRect('solid');
  const dirA = rng() * Math.PI * 2;
  const top = { x: Math.cos(dirA) * lean, y: H, z: Math.sin(dirA) * lean };
  if (H > 0) {
    const pts = [], radii = [];
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pts.push({ x: top.x * t * t, y: H * t, z: top.z * t * t });
      radii.push(R * (1 + 2 * Math.max(0, 0.25 - t)) * (1 - 0.15 * t));
    }
    addTube(b, pts, radii, {
      sides: 6, color0: p.trunkColor ?? 0x4a3a28, color1: 0x5b4932,
      windFn: (q, t) => 0.25 * t * t, capEnd: false,
    });
  }
  const f = p.frond || {};
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0; // 0 = newest/upright
    const pitch = pNew + (pOld - pNew) * t + range(rng, -0.1, 0.1);
    const len = (f.length ?? 1.2) * (0.7 + 0.3 * Math.sin(Math.PI * (0.35 + 0.65 * t))) * range(rng, 0.9, 1.1);
    b.withMatrix(frame(top.x, top.y, top.z, i * 2.39996 + range(rng, -0.15, 0.15), 0), () =>
      addFrond(b, rng, { ...f, length: len, pitch, bend: (f.bend ?? 1.4) * (0.6 + 0.6 * t), windBase: H > 0 ? 0.25 : 0 }));
  }
  return b.build({ mirrorCards: !(p.frond && p.frond.atlas) });
}
