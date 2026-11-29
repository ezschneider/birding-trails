import { createBranchingTree, createLeaf, createSpecies, makeVariants } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeMaterial, makeLayer, place, settle, smooth, tintGeometry } from './common.js';

/**
 * Three trunk classes with a ~3x diameter range: rare giants with plank buttresses, medium trees and
 * many slim, leaning understory-canopy trees.
 */
const VARIANTS = [
  { name: 'giant', height: 34, trunkRadius: 0.78, buttress: 6, buttressHeight: 4.6, buttressReach: 2.7, lean: 0.9,
    bark: 0x978e7c, tip: 0x6a6354, crown: 12, leaf: { color: 0x2c5a28, tipColor: 0x7da03c }, scale: [0.9, 1.3], weight: 0.22 },
  { name: 'medium', height: 29, trunkRadius: 0.42, buttress: 4, buttressHeight: 2.0, buttressReach: 1.2, lean: 1.4,
    bark: 0x6f6050, tip: 0x504637, crown: 9, leaf: { color: 0x34622a, tipColor: 0x8aa844 }, scale: [0.8, 1.25], weight: 0.4 },
  { name: 'slim', height: 22, trunkRadius: 0.22, buttress: 0, buttressHeight: 0, buttressReach: 0, lean: 3.2,
    bark: 0x7d806c, tip: 0x5a5c48, crown: 6, leaf: { color: 0x26502a, tipColor: 0x6f9a3a }, scale: [0.8, 1.3], weight: 0.46 },
];

/**
 * Canopy trees (jequitiba / figueira style): trunks dominate; each crown is sparse, and a separate
 * "canopy ceiling" of big overlapping leaf cards high above closes the roof (with gaps at clearings).
 * @param {ReturnType<import('./env.js').createEnv>} env
 * @returns {{layers: any[], colliders: {x:number,z:number,radius:number}[],
 *   trees: {x:number,y:number,z:number,radius:number,height:number,scale:number,variant:number}[]}}
 */
export function buildCanopyTrees(env) {
  const species = createSpecies({
    generator: (rng, p) => {
      const g = createBranchingTree(rng, {
        height: p.height, trunkRadius: p.trunkRadius, lean: p.lean, buttress: p.buttress,
        buttressHeight: p.buttressHeight, buttressReach: p.buttressReach,
        levels: 2, branchCount: 2, crownStart: 0.7, crownLength: p.crown, spread: 1.0, upBias: 0.3, lengthRatio: 0.66,
        barkColor: p.bark, barkTipColor: p.tip,
        leaf: { shape: 'paddle', size: p.leafSize, width: p.leafSize * 0.85, count: p.leafCount, spread: p.leafSize * 1.0, ...p.leaf },
      });
      // Streaky, patchy bark (lichen / damp stains): two passes at different scales.
      tintGeometry(g, rng, { amount: 0.5, freq: 1.5, vertical: 0.1, hue: 0.1 });
      return tintGeometry(g, rng, { amount: 0.22, freq: 5, vertical: 0.5 });
    },
    params: (i) => ({ ...VARIANTS[i], leafSize: 2.9, leafCount: 3 }),
    farParams: (p) => (i) => ({ ...p(i), leafSize: 5.2, leafCount: 2 }),
    variants: VARIANTS.length, seed: 11, lodDistance: 50, cullDistance: 120,
  });

  const clump = makeNoise2D(4107);
  const forest = (x, z) => {
    const d = env.trailD(x, z);
    const n = clump(x * 0.035, z * 0.035) * 0.5 + 0.5;
    const grove = 0.22 + 0.95 * smooth(0.3, 0.65, n);
    return grove * (0.45 + 0.55 * (1 - smooth(35, 120, d))) * env.closedness(x, z) * (1 - env.riparian(x, z) * 0.4);
  };
  const transforms = place(env, {
    count: 900, rng: 4101, minSpacing: 5.2, slopeMax: 0.95, rotationRandom: Math.PI * 2, tiltRandom: 0.03,
    densityAt: forest,
    avoid: (x, z) => env.blocked(x, z, 3.0, 3.2) || env.viewD(x, z) < 3.2,
  });

  // Assign classes: few giants, kept apart from each other; individual scales.
  const rng = mulberry32(4202);
  const giants = [];
  const K = VARIANTS.length;
  for (const t of transforms) {
    let v = rng() < VARIANTS[0].weight ? 0 : rng() < 0.4 / 0.78 ? 2 : 1;
    if (v === 0 && giants.some((g) => (g.x - t.x) ** 2 + (g.z - t.z) ** 2 < 16 * 16)) v = 1;
    if (v === 0) giants.push(t);
    const [s0, s1] = VARIANTS[v].scale;
    const s = s0 + (s1 - s0) * rng();
    t.sx = t.sz = s; t.sy = s * (0.92 + rng() * 0.25);
    t.rand = (v + 0.5) / K;
  }
  // Sink to the lowest ground under the (buttressed) footprint.
  for (const t of transforms) {
    const v = VARIANTS[Math.floor(t.rand * K)];
    t.y = env.groundAt(t.x, t.z);
    const r = (v.buttress ? v.buttressReach * 0.7 + v.trunkRadius : v.trunkRadius * 1.3) * t.sx;
    let m = t.y;
    for (let a = 0; a < 4; a++) m = Math.min(m, env.groundAt(t.x + Math.cos(a * 1.57) * r, t.z + Math.sin(a * 1.57) * r));
    t.y = m - 0.12;
  }
  void settle;

  const colliders = [], trees = [];
  for (const t of transforms) {
    const vi = Math.floor(t.rand * K), v = VARIANTS[vi];
    colliders.push({ x: t.x, z: t.z, radius: v.trunkRadius * (v.buttress > 4 ? 1.55 : 1.25) * t.sx + 0.2 });
    trees.push({ x: t.x, y: t.y, z: t.z, radius: v.trunkRadius * t.sx, height: v.height * t.sy, scale: t.sx, variant: vi });
  }

  const { material, depth } = makeMaterial({
    translucency: 0.55,
    moss: { color: 0x4f6e2a, amount: 0.8, upFacing: 0.1 },
    wind: { strength: 0.7, frequency: 0.55, flutter: 0.2 },
  });
  const trunkLayer = makeLayer(species, transforms, material, { cellSize: 160, cast: true, receive: true, depth });

  // Canopy ceiling: big overlapping leaf cards at crown height.
  const leafGeos = makeVariants(createLeaf, 2, (i) => ({
    shape: 'paddle', length: 6.5, width: 5.2, segments: 3, curl: 0.12, fold: 0.1,
    color: i ? 0x2f5e2b : 0x27522a, tipColor: i ? 0x86a843 : 0x6f9c3a, wind0: 0.5, wind1: 1, jitter: 0.12,
  }), 91);
  for (const g of leafGeos) g.translate(-3.5, 0, 0);
  const roof = { near: leafGeos, far: null, lodDistance: Infinity, cullDistance: 150 };
  const roofNoise = makeNoise2D(4909);
  const ceiling = place(env, {
    count: 6500, rng: 4301, scaleRange: [0.8, 1.4], tiltRandom: 0.35, rotationRandom: Math.PI * 2,
    heightAt: (x, z) => env.groundAt(x, z) + 22 + 7 * (roofNoise(x * 0.03, z * 0.03) * 0.5 + 0.5),
    densityAt: (x, z) => {
      const gap = smooth(0.55, 1.15, env.closedness(x, z) * 1.0 + 0.0) ;
      const n = roofNoise(x * 0.09 + 50, z * 0.09) * 0.5 + 0.5;
      return gap * (0.35 + 0.65 * smooth(0.15, 0.5, n)) * (0.55 + 0.45 * (1 - smooth(60, 150, env.trailD(x, z))));
    },
  });
  const roofMat = makeMaterial({ translucency: 0.8, wind: { strength: 0.8, frequency: 0.5, flutter: 0.3 } });
  const roofLayer = makeLayer(roof, ceiling, roofMat.material, { cellSize: 192, depth: roofMat.depth });
  return { layers: [trunkLayer, roofLayer], colliders, trees };
}
