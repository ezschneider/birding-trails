import { createBranchingTree, createCrownCluster, createSpecies, makeVariants } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeFoliage, makeLayer, place, smooth, tintGeometry } from './common.js';

/**
 * Trunk classes: thick emergent giants with plank buttresses (about 20% of the trees), stocky
 * medium trees and fewer slim leaning ones.
 */
const VARIANTS = [
  { name: 'giant', height: 36, trunkRadius: 0.74, buttress: 7, buttressHeight: 5.2, buttressReach: 3.0, lean: 1.0, levels: 2, branches: 3,
    bark: 0x7c7261, tip: 0x5a5346, crown: 13, radius: 4.8, cards: 20, scale: [0.85, 1.3] },
  { name: 'medium', height: 29, trunkRadius: 0.44, buttress: 4, buttressHeight: 2.2, buttressReach: 1.3, lean: 1.6, levels: 2, branches: 3,
    bark: 0x76664f, tip: 0x504637, crown: 10, radius: 3.6, cards: 18, scale: [0.55, 1.2] },
];

const CROWN_COLORS = [
  { color: 0x24502a, tipColor: 0x86a843 },
  { color: 0x2a5a2c, tipColor: 0x93b04a },
  { color: 0x1f4a2a, tipColor: 0x739c3c },
];

/**
 * Canopy trees: trunks dominate (emergent buttressed giants among medium and slim trees); crowns are
 * soft crown clusters, and a separate roof of big crown blobs closes the canopy except at clearings.
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildCanopyTrees(env) {
  const tile = ['cluster0', 'cluster1', 'cluster2'];
  const species = createSpecies({
    generator: (rng, p) => {
      const g = createBranchingTree(rng, {
        height: p.height, trunkRadius: p.trunkRadius, lean: p.lean, buttress: p.buttress,
        buttressHeight: p.buttressHeight, buttressReach: p.buttressReach,
        levels: p.levels, branchCount: p.branches, crownStart: 0.7, crownLength: p.crown, spread: 1.0, upBias: 0.3, lengthRatio: 0.66,
        barkColor: p.bark, barkTipColor: p.tip, atlas: { tile },
        leaf: { cluster: { radius: p.radius, height: p.radius * 1.1, cardCount: p.cards, tile, ...p.colors } },
      });
      // Streaky, patchy bark (lichen / damp stains): two passes at different scales (affects crowns subtly).
      tintGeometry(g, rng, { amount: 0.5, freq: 1.5, vertical: 0.1, hue: 0.1 });
      return tintGeometry(g, rng, { amount: 0.2, freq: 5, vertical: 0.5 });
    },
    params: (i) => ({ ...VARIANTS[i], colors: CROWN_COLORS[i] }),
    farParams: (p) => (i) => ({ ...p(i), cards: Math.ceil(p(i).cards * 0.4), radius: p(i).radius * 1.15 }),
    impostorParams: (p) => (i) => ({ ...p(i), cards: 4, radius: p(i).radius * 1.3, levels: 1, branches: 2 }),
    variants: VARIANTS.length, seed: 11, lodDistance: 45, impostorDistance: 95, cullDistance: 150,
  });

  // --- placement: giants first (kept apart, concentrated along the trail), then the rest ---
  const clump = makeNoise2D(4107);
  const grove = (x, z) => {
    const n = clump(x * 0.035, z * 0.035) * 0.5 + 0.5;
    return 0.25 + 0.95 * smooth(0.3, 0.65, n);
  };
  const avoid = (x, z) => env.blocked(x, z, 3.2, 3.4) || env.viewD(x, z) < 3.2;
  const giants = place(env, {
    count: 240, rng: 4101, minSpacing: 12, slopeMax: 0.8, rotationRandom: Math.PI * 2, tiltRandom: 0.02,
    densityAt: (x, z) => (0.3 + 0.7 * (1 - smooth(8, 90, env.trailD(x, z)))) * env.closedness(x, z) * (0.6 + 0.4 * grove(x, z)),
    avoid,
  });
  const rng = mulberry32(4202);
  // Guaranteed emergent giants close to the first viewpoints.
  for (const v of [0, 1, 2, 4]) {
    for (const p of env.focus(v, v === 1 ? 2 : 1, rng, 4.8, 4.5)) giants.push({ x: p.x, z: p.z, y: 0, qx: 0, qy: 0, qz: 0, qw: 1, sx: 1, sy: 1, sz: 1, rand: 0 });
  }
  const others = place(env, {
    count: 520, rng: 4301, minSpacing: 5.4, slopeMax: 0.95, rotationRandom: Math.PI * 2, tiltRandom: 0.03,
    densityAt: (x, z) => grove(x, z) * (0.45 + 0.55 * (1 - smooth(35, 120, env.trailD(x, z)))) * env.closedness(x, z) * (1 - env.riparian(x, z) * 0.4),
    avoid: (x, z) => avoid(x, z) || giants.some((g) => (g.x - x) ** 2 + (g.z - z) ** 2 < 5.5 * 5.5),
  });
  const K = VARIANTS.length;
  const all = [];
  for (const t of giants) { t.rand = 0.5 / K; all.push(t); }
  for (const t of others) {
    const v = 1;
    t.rand = (v + 0.5) / K;
    all.push(t);
  }
  for (const t of all) {
    const v = VARIANTS[Math.floor(t.rand * K)];
    const [s0, s1] = v.scale;
    const s = s0 + (s1 - s0) * rng();
    t.sx = t.sz = s; t.sy = v.name === 'giant' ? s * (0.92 + rng() * 0.25) : 0.85 + 0.45 * s;
    if (t.qw === 1 && t.qy === 0) { const a = rng() * 6.28; t.qy = Math.sin(a / 2); t.qw = Math.cos(a / 2); }
    // Sink to the lowest ground under the (buttressed) footprint.
    t.y = env.groundAt(t.x, t.z);
    const r = (v.buttress ? v.buttressReach * 0.7 + v.trunkRadius : v.trunkRadius * 1.3) * s;
    let m = t.y;
    for (let a = 0; a < 4; a++) m = Math.min(m, env.groundAt(t.x + Math.cos(a * 1.57) * r, t.z + Math.sin(a * 1.57) * r));
    t.y = m - 0.12;
  }

  const colliders = [], trees = [];
  for (const t of all) {
    const vi = Math.floor(t.rand * K), v = VARIANTS[vi];
    colliders.push({ x: t.x, z: t.z, radius: v.trunkRadius * (v.buttress > 4 ? 1.55 : 1.25) * t.sx + 0.2 });
    trees.push({ x: t.x, y: t.y, z: t.z, radius: v.trunkRadius * t.sx, height: v.height * t.sy, scale: t.sx, variant: vi });
  }

  const material = makeFoliage(env, {
    soft: true, translucency: 0.45,
    moss: { color: 0x4f6e2a, amount: 0.6, upFacing: 0.1 },
    wind: { strength: 0.7, frequency: 0.55, flutter: 0.2 },
  });
  const trunkLayer = makeLayer(species, all, material, { cellSize: 160, cast: true, receive: true });

  // --- canopy roof: big soft crown blobs at crown height; gaps only at the clearings ---
  const roofSpecies = createSpecies({
    generator: (rng, p) => createCrownCluster(rng, {
      radius: p.radius, height: p.radius * 0.75, cardCount: p.cards, cardSize: p.radius * 0.85, tile,
      color: p.color, tipColor: p.tipColor, bottomFlat: 0.8, outward: 0.6,
    }),
    params: (i) => ({ radius: 6.5, cards: 22, ...CROWN_COLORS[i] }),
    farParams: (p) => (i) => ({ ...p(i), cards: 14, radius: 7 }),
    impostorParams: (p) => (i) => ({ ...p(i), cards: 5, radius: 7.5 }),
    variants: 2, seed: 91, lodDistance: 55, impostorDistance: 110, cullDistance: 150,
  });
  const roofNoise = makeNoise2D(4909);
  const roof = place(env, {
    count: 1500, rng: 4401, scaleRange: [0.8, 1.35], tiltRandom: 0.1, rotationRandom: Math.PI * 2, scaleYRange: [0.8, 1.1],
    heightAt: (x, z) => env.groundAt(x, z) + 21 + 7 * (roofNoise(x * 0.03, z * 0.03) * 0.5 + 0.5),
    densityAt: (x, z) => {
      const gap = smooth(0.55, 1.1, env.closedness(x, z));
      const n = roofNoise(x * 0.09 + 50, z * 0.09) * 0.5 + 0.5;
      return gap * (0.5 + 0.5 * smooth(0.1, 0.4, n)) * (0.6 + 0.4 * (1 - smooth(60, 150, env.trailD(x, z))));
    },
  });
  const roofMat = makeFoliage(env, { soft: true, translucency: 0.7, wind: { strength: 0.6, frequency: 0.5, flutter: 0.3 } });
  const roofLayer = makeLayer(roofSpecies, roof, roofMat, { cellSize: 256 });
  void makeVariants;
  return { layers: [trunkLayer, roofLayer], colliders, trees };
}
