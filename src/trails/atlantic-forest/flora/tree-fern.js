import { createFernCrown, createSpecies } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeMaterial, makeLayer, place, settle, smooth, makeTransform, tintGeometry } from './common.js';

const HEIGHTS = [3.0, 4.6];

/**
 * Samambaiaçu (Cyathea): thick dark fibrous trunk topped by a wide crown of long arching fronds.
 * Frequent along the stream, damp hollows and trail margins; guaranteed specimens near each viewpoint.
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildTreeFerns(env) {
  const species = createSpecies({
    generator: (rng, p) => tintGeometry(createFernCrown(rng, {
      frondCount: p.fronds, trunkHeight: p.height, trunkRadius: p.radius, trunkLean: 0.15 + p.height * 0.07,
      trunkColor: 0x3a2b1d, pitchRange: [1.2, -0.1],
      frond: {
        length: p.frondLength, pinnaCount: p.pinnae, pinnaLength: 0.5, pinnaWidth: p.pinnaWidth, bend: 1.7, sweep: 0.55,
        leafletPitch: 0.2, color: 0x2a5e29, tipColor: 0x7fa845, rachisColor: 0x4a5a2a,
      },
    }), rng, { amount: 0.3, freq: 3, vertical: 0.6 }),
    params: (i) => ({ height: HEIGHTS[i], radius: 0.17 + i * 0.035, fronds: 10, frondLength: 2.5 + i * 0.35, pinnae: 9, pinnaWidth: 0.12 }),
    farParams: (p) => (i) => ({ ...p(i), fronds: 8, pinnae: 5, pinnaWidth: 0.22 }),
    variants: 2, seed: 31, lodDistance: 20, cullDistance: 80,
  });

  const clump = makeNoise2D(311);
  const transforms = place(env, {
    count: 420, rng: 6101, minSpacing: 2.8, scaleRange: [0.85, 1.3], rotationRandom: Math.PI * 2, tiltRandom: 0.06,
    slopeMax: 0.8,
    densityAt: (x, z) => {
      const n = clump(x * 0.05 + 7, z * 0.05) * 0.5 + 0.5;
      const wet = env.riparian(x, z);
      return (0.3 + 0.5 * smooth(0.4, 0.75, n) + 0.55 * wet) * smooth(2.0, 3.4, env.trailD(x, z));
    },
    avoid: (x, z) => env.blocked(x, z, 2.3, 2.6) || env.viewD(x, z) < 2.0,
  });
  const fr = mulberry32(6202);
  for (let v = 0; v < 5; v++) {
    for (const p of env.focus(v, 2, fr, 2.4, 2.8)) {
      transforms.push(makeTransform(env.groundAt, p.x, p.z, { yaw: fr() * 6.28, scale: 1 + fr() * 0.3, rand: fr() }));
    }
  }
  settle(transforms, env.groundAt, 0.5, 0.06);

  const { material, depth } = makeMaterial({
    translucency: 0.7, wind: { strength: 0.32, frequency: 0.9, flutter: 0.3 },
  });
  const layer = makeLayer(species, transforms, material, { cellSize: 160, depth });
  return { layers: [layer], count: transforms.length };
}
