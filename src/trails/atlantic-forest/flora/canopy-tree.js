import * as THREE from 'three';
import { createBranchingTree, createCrownCluster, createSpecies } from '../../../engine/flora-kit/index.js';
import { scatter } from '../../../engine/scatter.js';
import { MeshBuilder, toColor } from '../../../engine/flora-kit/builder.js';
import { tileRect } from '../../../engine/flora-kit/leaf-atlas.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeFoliage, makeLayer, merge, place, smooth, tintGeometry, liftNormals } from './common.js';

/**
 * Three crown tiers: understory trees (8-12 m), canopy trees (19-26 m) and a few buttressed emergents
 * (29-36 m) that poke above the roof. `sx` (thickness) and `sy` (height) vary independently per tree.
 */
const VARIANTS = [
  { name: 'under', height: 10, trunkRadius: 0.13, buttress: 0, buttressHeight: 0, buttressReach: 0, lean: 0.9, levels: 2, branches: 2,
    crownStart: 0.5, crown: 4.2, radius: 2.1, cards: 12, bark: 0x6f6350, tip: 0x4f4636, sides: 12, scaleX: [0.7, 1.6], scaleY: [0.8, 1.2] },
  { name: 'canopy', height: 22, trunkRadius: 0.36, buttress: 3, buttressHeight: 1.9, buttressReach: 1.0, lean: 1.4, levels: 2, branches: 3,
    crownStart: 0.68, crown: 8.5, radius: 3.8, cards: 18, bark: 0x75664f, tip: 0x4e4536, sides: 16, scaleX: [0.7, 1.55], scaleY: [0.88, 1.16] },
  { name: 'emergent', height: 32, trunkRadius: 0.78, buttress: 7, buttressHeight: 5.0, buttressReach: 3.0, lean: 1.0, levels: 2, branches: 3,
    crownStart: 0.72, crown: 12, radius: 5.0, cards: 20, bark: 0x6f6454, tip: 0x4c4437, sides: 20, scaleX: [0.8, 1.4], scaleY: [0.92, 1.12] },
];

const CROWN_COLORS = [
  { color: 0x24502a, tipColor: 0x86a843 },
  { color: 0x2a5a2c, tipColor: 0x93b04a },
  { color: 0x1f4a2a, tipColor: 0x739c3c },
];

/** Lightened, slightly desaturated crown colours for far geometry (aerial perspective). */
const HAZE = new THREE.Color(0x86a578);
const haze = (c, k) => ({
  color: new THREE.Color(c.color).lerp(HAZE, k).getHex(), tipColor: new THREE.Color(c.tipColor).lerp(HAZE, k * 0.7).getHex(),
});

/**
 * Own trunk with many radial segments, bark fluting, dark vertex-colour streaks, and tapering buttress wedges whose
 * colour follows the trunk and darkens toward the tips and the ground.
 * @param {number} seed
 * @param {object} p variant params (+ `sides`, `ringStep`, `finRows`)
 * @param {{x:number,z:number}} top trunk top offset (matches createBranchingTree's S-curve)
 */
function buildTrunk(seed, p, top) {
  const H = p.height, R = p.trunkRadius;
  const noise = makeNoise2D(seed % 100003);
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const b = new MeshBuilder();
  b.uvRemap = tileRect('solid');
  const bark = toColor(p.bark), tip = toColor(p.tip), col = new THREE.Color();
  const windAt = (y) => Math.min(1, 0.8 * (Math.max(0, y) / H) ** 2);
  const fb = p.buttress ? 0.45 : 0.28;
  const radiusAt = (t) => R * (1 + fb * Math.max(0, 1 - t * 4.5) ** 2) * (1 - 0.45 * t);
  const sides = p.sides, N = Math.max(6, Math.round(H / p.ringStep));
  const colorAt = (t, a, bump) => {
    const streak = 0.78 + 0.34 * (noise(Math.cos(a) * 2.2 + 10, Math.sin(a) * 2.2 + t * H * 0.12) * 0.5 + 0.5);
    col.copy(bark).lerp(tip, Math.min(1, t * 1.1)).multiplyScalar(streak * (0.62 + 0.5 * bump) * (0.72 + 0.28 * smooth(0, 0.1, t)));
    return col;
  };
  const rings = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = H * t;
    const cx = top.x * t * t, cz = top.z * t * t, r0 = radiusAt(t);
    const ring = [];
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const n1 = noise(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + y * 0.45) * 0.5 + 0.5; // vertical fluting
      const n2 = noise(Math.cos(a) * 9 + 50, Math.sin(a) * 9 + y * 1.6) * 0.5 + 0.5; // fine fissures
      const bump = n1 * 0.65 + n2 * 0.35;
      const flute = (p.buttress ? 0.09 : 0.06) * (1 + 1.4 * Math.max(0, 1 - t * 6));
      const r = r0 * (1 + flute * (bump - 0.5) * 2);
      const c = colorAt(t, a, bump);
      ring.push(b.vert(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, c, s / sides, t, windAt(y)));
    }
    rings.push(ring);
  }
  for (let i = 0; i < N; i++) for (let s = 0; s < sides; s++) b.quad(rings[i][s], rings[i][s + 1], rings[i + 1][s + 1], rings[i + 1][s]);
  // Closed cap on top (hidden by branches).
  const topV = b.vert(top.x, H, top.z, tip, 0.5, 1, windAt(H));
  for (let s = 0; s < sides; s++) b.tri(rings[N][s], rings[N][s + 1], topV);

  // Buttress wedges: two thin sheets meeting at the outer edge, so they read as plank roots from every side.
  if (p.buttress) {
    const n = p.buttress, rows = p.finRows;
    const a0 = rng() * Math.PI * 2;
    for (let f = 0; f < n; f++) {
      const a = a0 + (f / n) * Math.PI * 2 + (rng() - 0.5) * 0.5;
      const reach = p.buttressReach * (0.7 + rng() * 0.5), hh = p.buttressHeight * (0.7 + rng() * 0.5);
      const cx = Math.cos(a), cz = Math.sin(a), tx = -cz, tz = cx;
      const sheets = [-1, 1].map(() => []);
      for (let i = 0; i <= rows; i++) {
        const u = i / rows, y = hh * u;
        const inner = radiusAt(y / H) * 0.7;
        const outer = inner + reach * (1 - u) ** 2.2 + 0.02;
        const thick = (0.1 + 0.05 * p.trunkRadius) * (1 - 0.75 * u);
        const k = 0.5 + 0.5 * u; // darker near the ground
        const ci = colorAt(y / H, a, 0.5).clone().multiplyScalar(0.45 * (0.75 + 0.25 * k));
        const co = ci.clone().multiplyScalar(0.6);
        [-1, 1].forEach((sd, si) => {
          const vi = b.vert(cx * inner + tx * thick * sd, y, cz * inner + tz * thick * sd, ci, 0, u, windAt(y));
          const vo = b.vert(cx * outer, y, cz * outer, co, 1, u, windAt(y));
          sheets[si].push([vi, vo]);
        });
      }
      b.cardMode = true;
      for (let si = 0; si < 2; si++) {
        for (let i = 0; i < rows; i++) {
          const [l0, o0] = sheets[si][i], [l1, o1] = sheets[si][i + 1];
          if (si === 0) b.quad(l0, o0, o1, l1); else b.quad(l0, l1, o1, o0);
        }
      }
      b.cardMode = false;
    }
  }
  const g = b.build({ mirrorCards: false });
  tintGeometry(g, rng, { amount: 0.4, freq: 1.2, vertical: 0.12, hue: 0.08 });
  return tintGeometry(g, rng, { amount: 0.18, freq: 5, vertical: 0.5 });
}

/**
 * Canopy trees: three crown tiers with clustered trunk positions and gaps. Trunks are built with many radial
 * segments (own loft + buttress wedges) and bark streaks; crowns are soft crown clusters; a thin roof of crown
 * blobs closes the canopy except at clearings.
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildCanopyTrees(env) {
  const tile = ['cluster0', 'cluster1', 'cluster2'];
  const gen = (rng, p) => {
      const seed = Math.floor(rng() * 4294967295);
      // Crown + branches from the kit; its own (few-sided) trunk and buttress cards are stripped and replaced.
      const g = createBranchingTree(seed, {
        height: p.height, trunkRadius: p.trunkRadius, lean: p.lean, buttress: p.buttress,
        buttressHeight: p.buttressHeight, buttressReach: p.buttressReach,
        levels: p.levels, branchCount: p.branches, crownStart: p.crownStart, crownLength: p.crown, spread: 1.0, upBias: 0.3,
        lengthRatio: 0.66, barkColor: p.bark, barkTipColor: p.tip, atlas: { tile },
        leaf: { cluster: { radius: p.radius, height: p.radius * 1.1, cardCount: p.cards, tile, ...(p.cardSize ? { cardSize: p.cardSize } : {}), ...(p.haze ? haze(p.colors, p.haze) : p.colors) } },
      });
      // The kit builds trunk first (tube: steps x sides quads + cap), then buttress cards (4 rows x 2 tris per fin).
      const R = p.trunkRadius, ts = Math.max(6, Math.round(p.height / 1.5));
      const r0 = R * (p.buttress ? 1.35 : 1.2), ks = r0 > 0.45 ? 11 : r0 > 0.12 ? 7 : 5;
      const strip = ts * ks * 2 + ks + (p.buttress ? p.buttress * 8 : 0);
      g.setIndex(new THREE.BufferAttribute(g.index.array.slice(strip * 3), 1));
      const dirA = mulberry32(seed)() * Math.PI * 2; // first draw of createBranchingTree = lean direction
      const top = { x: Math.cos(dirA) * p.lean, z: Math.sin(dirA) * p.lean };
      tintGeometry(g, rng, { amount: 0.2, freq: 1.5, vertical: 0.3 });
      liftNormals(g, p.lift ?? 0.3);
      return merge([g, buildTrunk(seed, p, top)]);
  };
  const baseParams = (i) => ({ ...VARIANTS[i], colors: CROWN_COLORS[i], ringStep: 0.8, finRows: 6 });
  const impostorOf = (p) => (i) => ({ ...p(i), cards: 10, radius: p(i).radius * 1.2, cardSize: p(i).radius * 0.75, haze: 0.4, lift: 0.6, levels: 1, branches: 2, sides: 5, ringStep: 5, finRows: 2, buttress: Math.min(p(i).buttress, 4) });
  const species = createSpecies({
    generator: gen,
    params: baseParams,
    farParams: (p) => (i) => ({ ...p(i), cards: Math.ceil(p(i).cards * 0.55), radius: p(i).radius * 1.1, cardSize: p(i).radius * 0.85, haze: 0.2, lift: 0.45, sides: 9, ringStep: 2.2, finRows: 3 }),
    impostorParams: impostorOf,
    variants: VARIANTS.length, seed: 11, lodDistance: 40, impostorDistance: 80, cullDistance: 120,
  });

  // --- placement: clusters of trunks with gaps between them ---
  const clump = makeNoise2D(4107);
  const grove = (x, z) => 0.2 + 0.8 * smooth(0.28, 0.62, clump(x * 0.035, z * 0.035) * 0.5 + 0.5);
  const gap = makeNoise2D(4108); // small canopy gaps (light, fewer trunks)
  const open = (x, z) => 1 - 0.85 * smooth(0.62, 0.8, gap(x * 0.06 + 3, z * 0.06) * 0.5 + 0.5);
  const K = VARIANTS.length;
  const trailClear = [2.4, 3.4, 5.0];
  const avoid = (x, z, vi) => env.blocked(x, z, trailClear[vi], 3.2) || env.viewD(x, z) < 3.2;

  const rng = mulberry32(4202);
  const all = [];
  const radiusOf = (t) => VARIANTS[t.vi].trunkRadius * (VARIANTS[t.vi].buttress > 4 ? 1.5 : 1.15) * t.sx;
  const fits = (x, z, vi, sx) => {
    const r = VARIANTS[vi].trunkRadius * (VARIANTS[vi].buttress > 4 ? 1.5 : 1.15) * sx;
    for (let i = 0; i < all.length; i++) {
      const o = all[i], d = Math.hypot(o.x - x, o.z - z);
      if (d < r + radiusOf(o) + 0.9 + (vi === 2 || o.vi === 2 ? 3 : 0)) return false;
    }
    return true;
  };
  const add = (x, z, vi, force = false) => {
    if (!force && (avoid(x, z, vi) || env.closedness(x, z) < 0.5)) return false;
    const v = VARIANTS[vi];
    // Thickness skewed to thin (many slim trunks, a few very fat ones); height independent of it.
    const sx = v.scaleX[0] + (v.scaleX[1] - v.scaleX[0]) * rng() ** 1.6;
    if (!force && !fits(x, z, vi, sx)) return false;
    const sy = v.scaleY[0] + (v.scaleY[1] - v.scaleY[0]) * rng();
    all.push({ x, z, vi, sx, sy });
    return true;
  };

  // Emergents first (kept far apart), then cluster centres, then members around them.
  const emergents = place(env, {
    count: 60, rng: 4101, minSpacing: 22, slopeMax: 0.8,
    densityAt: (x, z) => (0.35 + 0.65 * (1 - smooth(8, 60, env.trailD(x, z)))) * env.closedness(x, z) * open(x, z) * (0.5 + 0.5 * grove(x, z)),
    zoneDensity: { near: 1, mid: 0.6 },
    avoid: (x, z) => avoid(x, z, 2),
  });
  for (const e of emergents) add(e.x, e.z, 2);
  for (const v of [0, 1, 2, 4]) {
    for (const p of env.focus(v, v === 1 ? 2 : 1, rng, 5.2, 4.5)) add(p.x, p.z, 2, true);
  }
  const centres = place(env, {
    count: 340, rng: 4301, minSpacing: 9, slopeMax: 0.95,
    densityAt: (x, z) => grove(x, z) * open(x, z) * env.closedness(x, z) * (1 - env.riparian(x, z) * 0.35),
    zoneDensity: { near: 1, mid: 0.75 },
    avoid: (x, z) => env.blocked(x, z, 2.2, 3.0),
  });
  for (const c of centres) {
    const members = 3 + Math.floor(rng() * 5);
    for (let k = 0; k < members; k++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * (3 + rng() * 5);
      const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      const r = rng();
      // Zone thinning for members (mid zone: fewer, they render as far / impostor geometry).
      if (env.zones.zoneIndexAt(x, z) === 2 || (env.zones.zoneIndexAt(x, z) === 1 && rng() > 0.55)) continue;
      add(x, z, r < 0.32 ? 1 : r < 0.5 ? 1 : 0);
    }
  }
  // Scattered loners (young understory trees in the gaps).
  for (const c of place(env, {
    count: 220, rng: 4402, minSpacing: 4, slopeMax: 0.95, zoneDensity: { near: 1, mid: 0.3 },
    densityAt: (x, z) => 0.4 * (1 - 0.6 * grove(x, z)),
    avoid: (x, z) => env.blocked(x, z, 2.4, 3.0),
  })) add(c.x, c.z, 0);

  const placed = [];
  for (const o of all) {
    const v = VARIANTS[o.vi];
    const t = { x: o.x, z: o.z, y: 0, qx: 0, qy: 0, qz: 0, qw: 1, sx: o.sx, sy: o.sy, sz: o.sx, rand: (o.vi + 0.5) / K };
    const a = rng() * 6.28; t.qy = Math.sin(a / 2); t.qw = Math.cos(a / 2);
    // Sink to the lowest ground under the (buttressed) footprint.
    t.y = env.groundAt(o.x, o.z);
    const r = (v.buttress ? v.buttressReach * 0.7 + v.trunkRadius : v.trunkRadius * 1.3) * o.sx;
    let m = t.y;
    for (let k = 0; k < 4; k++) m = Math.min(m, env.groundAt(o.x + Math.cos(k * 1.57) * r, o.z + Math.sin(k * 1.57) * r));
    t.y = m - 0.12;
    placed.push(t);
  }

  const colliders = [], trees = [];
  placed.forEach((t, i) => {
    const o = all[i], v = VARIANTS[o.vi];
    if (v.trunkRadius * o.sx > 0.2) colliders.push({ x: t.x, z: t.z, radius: v.trunkRadius * (v.buttress > 4 ? 1.55 : 1.25) * t.sx + 0.2 });
    trees.push({ x: t.x, y: t.y, z: t.z, radius: v.trunkRadius * t.sx, height: v.height * t.sy, scale: t.sx, variant: o.vi });
  });

  const material = makeFoliage(env, {
    soft: true, translucency: 0.45,
    moss: { color: 0x4f6e2a, amount: 0.55, upFacing: 0.1 },
    wind: { strength: 0.7, frequency: 0.55, flutter: 0.2 },
  });
  const trunkLayer = makeLayer(species, placed, material, { cellSize: 256, cast: true, receive: true });


  // --- distant forest: sparse impostor-only trees in the far zone (> 40 m from the trail), seen across the valley
  //     and from the overview; the painted backdrop takes over beyond them. One cheap draw per tier. ---
  const distant = createSpecies({ generator: gen, params: impostorOf(baseParams), variants: VARIANTS.length, seed: 13 });
  const dTrees = scatter({
    bounds: env.terrain.bounds, heightAt: env.groundAt, zones: env.zones, zoneDensity: { near: 0, mid: 0, far: 1 },
    count: Math.round(2600 * env.k), rng: 4601, minSpacing: 5, slopeMax: 0.85, scaleRange: [0.8, 1.5], scaleYRange: [0.8, 1.15],
    densityAt: (x, z) => 0.25 + 0.75 * grove(x, z) * open(x, z),
    avoid: (x, z) => env.streamD(x, z) < 4 || env.viewD(x, z) < 3.2,
  });
  for (const t of dTrees) {
    const r = rng(), vi = r < 0.5 ? 0 : r < 0.97 ? 1 : 2;
    t.rand = (vi + 0.5) / K;
    const k = vi === 0 ? 0.9 : 1; // understory-tier trees are drawn a bit bigger so they register at distance
    t.sy *= k;
    t.y -= 0.2;
  }
  const distantLayer = makeLayer(distant, dTrees, material, { single: true, keepFar: true });

  // --- canopy roof: sparse crown blobs at varying height (tier between understory and emergents) ---
  const roofSpecies = createSpecies({
    generator: (rng, p) => liftNormals(createCrownCluster(rng, {
      radius: p.radius, height: p.radius * 0.75, cardCount: p.cards, cardSize: p.cardSize ?? p.radius * 0.85, tile,
      ...(p.haze ? haze(p, p.haze) : p), bottomFlat: 0.8, outward: 0.6,
    }), 0.35),
    params: () => ({ radius: 6.0, cards: 22, ...CROWN_COLORS[1] }),
    farParams: (p) => (i) => ({ ...p(i), cards: 14, radius: 6.8, cardSize: 5.2, haze: 0.2 }),
    impostorParams: (p) => (i) => ({ ...p(i), cards: 8, radius: 7.0, cardSize: 4.6, haze: 0.4 }),
    variants: 1, seed: 91, lodDistance: 50, impostorDistance: 100, cullDistance: 120,
  });
  // Crown blobs hang off the crown volumes of real trees (never free-floating): around each canopy / emergent
  // tree, in its upper third, so every blob has a trunk below it.
  const roofRng = mulberry32(4401);
  const roof = [];
  for (const tr of trees) {
    if (tr.variant === 0 || env.zones.zoneIndexAt(tr.x, tr.z) > 1) continue;
    const n = tr.variant === 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      if (roofRng() > 0.85 * Math.min(1, env.k + 0.25)) continue;
      const a = roofRng() * 6.283, d = (0.15 + roofRng() * 0.5) * (tr.variant === 2 ? 3.6 : 3);
      const x = tr.x + Math.cos(a) * d, z = tr.z + Math.sin(a) * d;
      if (env.blocked(x, z, 3.0, 0) || env.viewD(x, z) < 2) continue;
      const s = 0.75 + roofRng() * 0.45, yy = tr.y + tr.height * (0.68 + roofRng() * 0.24);
      const q = roofRng() * 6.283;
      roof.push({ x, y: yy, z, qx: 0, qy: Math.sin(q / 2), qz: 0, qw: Math.cos(q / 2), sx: s, sy: s * (0.75 + roofRng() * 0.3), sz: s, rand: roofRng() });
    }
  }
  const roofMat = makeFoliage(env, { soft: true, translucency: 0.7, wind: { strength: 0.6, frequency: 0.5, flutter: 0.3 } });
  const roofLayer = makeLayer(roofSpecies, roof, roofMat, { cellSize: 300 });
  return { layers: [trunkLayer, roofLayer, distantLayer], colliders, trees };
}
