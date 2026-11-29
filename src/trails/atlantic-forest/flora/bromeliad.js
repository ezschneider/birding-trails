import * as THREE from 'three';
import { createRosette, createSpecies } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeFoliage, makeLayer, place, settle, smooth, makeTransform } from './common.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Colour schemes: lime/green with a pale vase, green with a red heart, wine-red rosette. */
const SCHEMES = [
  { base: 0x3d6b2a, tip: 0x8bab45, center: 0xd2d878, length: 0.62, leafCount: 15, width: 0.17 },
  { base: 0x44752c, tip: 0x7ca03c, center: 0xc4301f, length: 0.7, leafCount: 16, width: 0.19 },
  { base: 0x6b2c2c, tip: 0xb5503a, center: 0xe0602c, length: 0.55, leafCount: 13, width: 0.16 },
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
      leafCount: p.leafCount, length: p.length, width: p.width, arch: 0.4, innerPitch: 1.4, outerPitch: 0.25,
      colors: { base: p.base, tip: p.tip, center: p.center }, atlas: { tile: 'strap' },
    }),
    params: (i) => SCHEMES[i + 1],
    farParams: (p) => (i) => ({ ...p(i), leafCount: Math.ceil(p(i).leafCount * 0.4), width: p(i).width * 1.5 }),
    impostorParams: (p) => (i) => ({ ...p(i), leafCount: 5, width: p(i).width * 2.2 }),
    variants: 2, seed: 21, lodDistance: 16, impostorDistance: 38, cullDistance: 62,
  });

  // Ground rosettes: patchy clumps.
  const patch = makeNoise2D(777);
  const ground = place(env, {
    count: 450, rng: 5201, minSpacing: 0.9, scaleRange: [0.7, 1.45], alignToNormal: 0.4, tiltRandom: 0.15,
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
    // Hosts: any trunk within ~30 m of the trail (epiphytes are only seen up close); thin understory trunks rarely.
    if (env.trailD(t.x, t.z) > 30 || t.radius < 0.1 || rng() > (t.variant === 0 ? 0.35 : 0.95) * Math.min(1, env.k + 0.2)) continue;
    const clumps = t.variant === 0 ? 1 : 2 + Math.floor(rng() * 4);
    for (let c = 0; c < clumps; c++) {
      // Heights spread from the base up into the crown (bromeliad clumps at several levels).
      const h0 = Math.min(t.height * 0.85, 1.0 + Math.pow(rng(), 1.2) * t.height * 0.8), a0 = rng() * Math.PI * 2;
      const n = 3 + Math.floor(rng() * 4);
      for (let i = 0; i < n; i++) {
        const h = Math.max(0.6, h0 + (rng() - 0.5) * 1.8), a = a0 + (rng() - 0.5) * 1.1;
        const r = t.radius * (1 - 0.45 * h / t.height) + 0.08;
        const nx = Math.cos(a), nz = Math.sin(a);
        u.set(nx * 0.82, 0.58, nz * 0.82).normalize();
        q1.setFromUnitVectors(UP, u);
        q2.setFromAxisAngle(u, rng() * Math.PI * 2);
        q2.multiply(q1);
        const s = 1.0 + rng() * 1.2;
        epi.push({
          x: t.x + nx * r, y: t.y + h, z: t.z + nz * r,
          qx: q2.x, qy: q2.y, qz: q2.z, qw: q2.w, sx: s, sy: s, sz: s, rand: rng(),
        });
      }
    }
  }

  // Guaranteed specimens near every viewpoint.
  const fr = mulberry32(5404);
  for (let v = 0; v < 5; v++) {
    for (const p of env.focus(v, 4, fr, 1.9, 2.4)) {
      const t = makeTransform(env.groundAt, p.x, p.z, { yaw: fr() * 6.28, scale: 1.1 + fr() * 0.5, rand: fr(), align: 0.4 });
      t.y -= 0.02;
      ground.push(t);
    }
  }

  const material = makeFoliage(env, { translucency: 0.5, wind: { strength: 0.12, frequency: 1.1, flutter: 0.2 } });
  const layer = makeLayer(species, ground.concat(epi), material, { single: true });
  return { layers: [layer], count: ground.length + epi.length };
}
