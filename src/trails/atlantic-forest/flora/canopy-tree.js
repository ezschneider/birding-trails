import { createBranchingTree, createSpecies } from '../../../engine/flora-kit/index.js';
import { makeMaterial, makeLayer, place, settle, smooth, tintGeometry } from './common.js';

/** Trunk variants: radius at breast height (m), height (m), buttress fins and bark tone. */
const VARIANTS = [
  { height: 27, trunkRadius: 0.62, buttress: 4, buttressHeight: 2.4, buttressReach: 1.3, lean: 0.8, bark: 0x857c6a, tip: 0x5f574a },
  { height: 31, trunkRadius: 0.78, buttress: 5, buttressHeight: 2.9, buttressReach: 1.6, lean: 1.2, bark: 0x6f6454, tip: 0x504a3c },
  { height: 35, trunkRadius: 0.92, buttress: 4, buttressHeight: 3.4, buttressReach: 1.8, lean: 0.5, bark: 0x968e7c, tip: 0x6a6354 },
];

/** Canopy species palette: dark glossy greens with golden new growth. */
const LEAF = [
  { color: 0x2c5a28, tipColor: 0x7da03c },
  { color: 0x34622a, tipColor: 0x8aa844 },
  { color: 0x26502a, tipColor: 0x6f9a3a },
];

/**
 * Giant buttressed canopy trees (jequitiba / figueira style): the trunks dominate, the crown is a
 * high, broken mass of large leaves. Placement is dense away from the trail and clearings.
 * @param {ReturnType<import('./env.js').createEnv>} env
 * @returns {{layers: any[], colliders: {x:number,z:number,radius:number}[],
 *   trees: {x:number,y:number,z:number,radius:number,height:number,scale:number,yaw:number}[]}}
 */
export function buildCanopyTrees(env) {
  const species = createSpecies({
    generator: (rng, p) => {
      const g = createBranchingTree(rng, {
        height: p.height, trunkRadius: p.trunkRadius, lean: p.lean, buttress: p.buttress,
        buttressHeight: p.buttressHeight, buttressReach: p.buttressReach,
        levels: p.levels, branchCount: p.branches, crownStart: 0.72, crownLength: 9.5, spread: 0.95, upBias: 0.3, lengthRatio: 0.66,
        barkColor: p.bark, barkTipColor: p.tip,
        leaf: { shape: 'oval', size: p.leafSize, width: p.leafSize * 0.62, count: p.leafCount, spread: p.leafSize * 1.1, ...p.leaf },
      });
      // Vertical bark streaks; stronger and cooler low on the trunk.
      return tintGeometry(g, rng, { amount: 0.28, freq: 1.6, vertical: 0.12, hue: 0.06 });
    },
    params: (i) => ({ ...VARIANTS[i], levels: 2, branches: 3, leafSize: 3.4, leafCount: 5, leaf: LEAF[i] }),
    farParams: (p) => (i) => ({ ...p(i), branches: 2, leafSize: 6, leafCount: 2 }),
    variants: VARIANTS.length, seed: 11, lodDistance: 55, cullDistance: 150,
  });

  const forest = (x, z) => {
    const d = env.trailD(x, z);
    return (0.4 + 0.6 * (1 - smooth(35, 120, d))) * env.closedness(x, z) * (0.55 + 0.45 * (1 - env.riparian(x, z) * 0.6));
  };
  const transforms = place(env, {
    count: 1250, rng: 4101, minSpacing: 7, slopeMax: 0.95,
    scaleRange: [0.6, 1.3], scaleYRange: [1.0, 1.35], rotationRandom: Math.PI * 2, tiltRandom: 0.03,
    densityAt: forest,
    avoid: (x, z) => env.blocked(x, z, 3.1, 3.2) || env.viewD(x, z) < 3.2,
  });
  settle(transforms, env.groundAt, 1.2, 0.12);

  const K = VARIANTS.length;
  const colliders = [], trees = [];
  for (const t of transforms) {
    const v = VARIANTS[Math.min(K - 1, Math.floor(t.rand * K))];
    // Yaw (rotation about Y) of the instance: q = (0, sin(a/2), 0, cos(a/2)) up to tilt.
    const yaw = 2 * Math.atan2(t.qy, t.qw);
    colliders.push({ x: t.x, z: t.z, radius: v.trunkRadius * 1.3 * t.sx + 0.25 });
    trees.push({ x: t.x, y: t.y, z: t.z, radius: v.trunkRadius * t.sx, height: v.height * t.sy, scale: t.sx, yaw });
  }

  const { material, depth } = makeMaterial({
    translucency: 0.55,
    moss: { color: 0x4f6e2a, amount: 0.62, upFacing: 0.2 },
    wind: { strength: 0.7, frequency: 0.55, flutter: 0.2 },
  });
  const layer = makeLayer(species, transforms, material, { cellSize: 128, cast: true, receive: true, depth });
  return { layers: [layer], colliders, trees };
}
