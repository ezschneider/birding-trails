import { createFernCrown, createSpecies } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeFoliage, makeLayer, place, settle, smooth, makeTransform, tintGeometry } from './common.js';

const HEIGHTS = [3.8];

/**
 * Samambaiaçu (Cyathea): thick dark fibrous trunk topped by a wide crown of long arching, textured
 * pinnate fronds. Frequent along the stream, damp hollows and trail margins; guaranteed specimens
 * near each viewpoint.
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildTreeFerns(env) {
  const species = createSpecies({
    generator: (rng, p) => tintGeometry(createFernCrown(rng, {
      frondCount: p.fronds, trunkHeight: p.height, trunkRadius: p.radius, trunkLean: 0.15 + p.height * 0.07,
      trunkColor: 0x3a2b1d, pitchRange: [1.2, -0.1],
      frond: {
        length: p.frondLength, pinnaCount: p.pinnae, pinnaLength: p.halfWidth, bend: 1.7, sweep: 0.55,
        leafletPitch: 0.2, color: 0x2f6a2a, tipColor: 0x86b04a, rachisColor: 0x4a5a2a, atlas: { tile: 'pinnate' },
      },
    }), rng, { amount: 0.3, freq: 3, vertical: 0.6 }),
    params: (i) => ({ height: HEIGHTS[i], radius: 0.19 + i * 0.04, fronds: 12, frondLength: 2.9 + i * 0.4, pinnae: 12, halfWidth: 0.6 }),
    farParams: (p) => (i) => ({ ...p(i), fronds: 8, pinnae: 8 }),
    impostorParams: (p) => (i) => ({ ...p(i), fronds: 5, pinnae: 4 }),
    variants: 1, seed: 31, lodDistance: 30, impostorDistance: 55, cullDistance: 85,
  });

  const clump = makeNoise2D(311);
  const transforms = place(env, {
    count: 420, rng: 6101, minSpacing: 2.8, scaleRange: [0.95, 1.4], rotationRandom: Math.PI * 2, tiltRandom: 0.06,
    slopeMax: 0.8,
    densityAt: (x, z) => {
      const n = clump(x * 0.05 + 7, z * 0.05) * 0.5 + 0.5;
      const wet = env.riparian(x, z);
      return (0.3 + 0.5 * smooth(0.4, 0.75, n) + 0.55 * wet) * smooth(2.9, 4.2, env.trailD(x, z));
    },
    avoid: (x, z) => env.blocked(x, z, 2.9, 2.6) || env.viewD(x, z) < 2.0,
  });
  const fr = mulberry32(6202);
  for (let v = 0; v < 5; v++) {
    for (const p of env.focus(v, 2, fr, 2.9, 2.8)) {
      transforms.push(makeTransform(env.groundAt, p.x, p.z, { yaw: fr() * 6.28, scale: 1 + fr() * 0.3, rand: fr() }));
    }
  }
  // Guaranteed trail-side specimens: one every ~9 m along the path on alternating sides (2.7-5.5 m off the axis),
  // so tree ferns are always in view from the path.
  {
    const curve = env.terrain.trailCurve, len = env.terrain.trail.length, tr = mulberry32(6303);
    for (let d = 6, side = 1; d < len - 4; d += 7 + tr() * 5, side = tr() < 0.7 ? -side : side) {
      const p = curve.getPointAt(d / len), q = curve.getPointAt(Math.min(1, (d + 1.5) / len));
      const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
      const off = 2.7 + tr() * 2.8;
      const x = p.x - (dz / l) * off * side + (tr() - 0.5) * 1.5, z = p.z + (dx / l) * off * side + (tr() - 0.5) * 1.5;
      if (env.blocked(x, z, 2.9, 2.6) || env.viewD(x, z) < 2.0) continue;
      transforms.push(makeTransform(env.groundAt, x, z, { yaw: tr() * 6.28, scale: 1.0 + tr() * 0.4, rand: tr() }));
    }
  }
  settle(transforms, env.groundAt, 0.5, 0.06);

  const material = makeFoliage(env, { translucency: 0.7, wind: { strength: 0.32, frequency: 0.9, flutter: 0.3 } });
  const layer = makeLayer(species, transforms, material, { single: true });
  return { layers: [layer], count: transforms.length };
}
