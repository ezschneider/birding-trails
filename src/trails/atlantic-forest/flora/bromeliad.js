import * as THREE from 'three';
import { createRosette, createSpecies } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeMaterial, makeLayer, place, settle, smooth } from './common.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Colour schemes: lime/green with a pale vase, green with a red heart, wine-red rosette. */
const SCHEMES = [
  { base: 0x3d6b2a, tip: 0x8bab45, center: 0xd2d878, length: 0.62, leafCount: 18, width: 0.085 },
  { base: 0x44752c, tip: 0x7ca03c, center: 0xc4301f, length: 0.7, leafCount: 20, width: 0.095 },
  { base: 0x6b2c2c, tip: 0xb5503a, center: 0xe0602c, length: 0.55, leafCount: 16, width: 0.08 },
];

/**
 * Bromeliads: spiral rosettes with an upright vase centre. Lie on the forest floor (clumped around
 * trunk bases and on slopes) and grow as epiphytes on canopy-tree trunks.
 * @param {ReturnType<import('./env.js').createEnv>} env
 * @param {{x:number,y:number,z:number,radius:number,height:number,scale:number}[]} trees canopy trees (epiphyte hosts)
 */
export function buildBromeliads(env, trees) {
  const species = createSpecies({
    generator: (rng, p) => createRosette(rng, {
      leafCount: p.leafCount, length: p.length, width: p.width, arch: 0.38, innerPitch: 1.4, outerPitch: 0.25,
      colors: { base: p.base, tip: p.tip, center: p.center },
    }),
    params: (i) => SCHEMES[i],
    farParams: (p) => (i) => ({ ...p(i), leafCount: Math.ceil(p(i).leafCount * 0.5), width: p(i).width * 1.6 }),
    variants: SCHEMES.length, seed: 21, lodDistance: 22, cullDistance: 90,
  });

  // Ground rosettes: patchy clumps.
  const patch = makeNoise2D(777);
  const ground = place(env, {
    count: 1500, rng: 5201, minSpacing: 0.9, scaleRange: [0.7, 1.45], alignToNormal: 0.4, tiltRandom: 0.15,
    densityAt: (x, z) => {
      const n = patch(x * 0.08, z * 0.08) * 0.5 + 0.5;
      const edge = smooth(1.6, 3.5, env.trailD(x, z));
      return (0.18 + 0.9 * smooth(0.4, 0.7, n)) * edge * (env.closedness(x, z) * 0.5 + 0.5);
    },
    avoid: (x, z) => env.blocked(x, z, 1.6, 2.4),
  });
  settle(ground, env.groundAt, 0.35, 0.02);

  // Epiphytes on trunks: a share of the trees near the trail host 1-4 rosettes each.
  const rng = mulberry32(5303);
  const epi = [];
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), u = new THREE.Vector3();
  for (const t of trees) {
    if (env.trailD(t.x, t.z) > 85 || rng() > 0.85 * Math.min(1, env.k + 0.2)) continue;
    const n = 2 + Math.floor(rng() * 4);
    for (let i = 0; i < n; i++) {
      const h = (1.2 + Math.pow(rng(), 1.8) * 10) * t.scale;
      const a = rng() * Math.PI * 2;
      const r = t.radius * (1 - 0.45 * h / t.height) + 0.08;
      const nx = Math.cos(a), nz = Math.sin(a);
      u.set(nx * 0.82, 0.58, nz * 0.82).normalize();
      q1.setFromUnitVectors(UP, u);
      q2.setFromAxisAngle(u, rng() * Math.PI * 2);
      q2.multiply(q1);
      const s = 1.0 + rng() * 1.0;
      epi.push({
        x: t.x + nx * r, y: t.y + h, z: t.z + nz * r,
        qx: q2.x, qy: q2.y, qz: q2.z, qw: q2.w, sx: s, sy: s, sz: s, rand: rng(),
      });
    }
  }

  const { material, depth } = makeMaterial({
    translucency: 0.5, wind: { strength: 0.12, frequency: 1.1, flutter: 0.2 },
  });
  const layer = makeLayer(species, ground.concat(epi), material, { cellSize: 96, depth });
  return { layers: [layer], count: ground.length + epi.length };
}
