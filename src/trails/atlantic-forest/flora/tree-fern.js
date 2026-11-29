import { createFernCrown, createSpecies } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { makeMaterial, makeLayer, place, settle, smooth } from './common.js';

const HEIGHTS = [2.3, 3.3, 4.5];

/**
 * Samambaiaçu (Cyathea): dark fibrous trunk topped by a wide crown of long arching fronds.
 * Frequent along the stream, damp hollows and trail margins.
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildTreeFerns(env) {
  const species = createSpecies({
    generator: (rng, p) => createFernCrown(rng, {
      frondCount: p.fronds, trunkHeight: p.height, trunkRadius: p.radius, trunkLean: 0.12 + p.height * 0.06,
      trunkColor: 0x33271b, pitchRange: [1.15, -0.05],
      frond: {
        length: p.frondLength, pinnaCount: p.pinnae, pinnaLength: 0.4, pinnaWidth: p.pinnaWidth, bend: 1.9, sweep: 0.55,
        leafletPitch: 0.18, color: 0x2a5e29, tipColor: 0x7fa845, rachisColor: 0x4a5a2a,
      },
    }),
    params: (i) => ({ height: HEIGHTS[i], radius: 0.1 + i * 0.015, fronds: 12, frondLength: 1.9 + i * 0.25, pinnae: 15, pinnaWidth: 0.075 }),
    farParams: (p) => (i) => ({ ...p(i), fronds: 8, pinnae: 6, pinnaWidth: 0.17 }),
    variants: HEIGHTS.length, seed: 31, lodDistance: 32, cullDistance: 125,
  });

  const clump = makeNoise2D(311);
  const transforms = place(env, {
    count: 800, rng: 6101, minSpacing: 2.4, scaleRange: [0.8, 1.3], rotationRandom: Math.PI * 2, tiltRandom: 0.06,
    slopeMax: 0.8,
    densityAt: (x, z) => {
      const n = clump(x * 0.05 + 7, z * 0.05) * 0.5 + 0.5;
      const wet = env.riparian(x, z);
      return (0.3 + 0.5 * smooth(0.4, 0.75, n) + 0.55 * wet) * smooth(2.0, 3.5, env.trailD(x, z));
    },
    avoid: (x, z) => env.blocked(x, z, 2.1, 2.6) || env.viewD(x, z) < 2.0,
  });
  settle(transforms, env.groundAt, 0.5, 0.06);

  const { material, depth } = makeMaterial({
    translucency: 0.7, wind: { strength: 0.32, frequency: 0.9, flutter: 0.3 },
  });
  const layer = makeLayer(species, transforms, material, { cellSize: 96, depth });
  return { layers: [layer], count: transforms.length };
}
