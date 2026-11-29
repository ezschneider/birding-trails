import { createPalm, createSpecies, MeshBuilder } from '../../../engine/flora-kit/index.js';
import { addTube } from '../../../engine/flora-kit/builder.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeMaterial, makeLayer, place, settle, merge, makeTransform, smooth, tintGeometry } from './common.js';

const HEIGHTS = [6.5, 9, 12];

/**
 * Juçara palm (Euterpe edulis): slender straight stem, a bright green crownshaft and a crown of
 * long arching pinnate leaves. Grows in loose groves of mixed ages (young palms are scaled down).
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildJucaraPalms(env) {
  const species = createSpecies({
    generator: (rng, p) => {
      const seed = Math.floor(rng() * 4294967295);
      const palm = createPalm(seed, {
        height: p.height, trunkRadius: 0.055, lean: p.lean, leafCount: p.leaves, leafLength: p.leafLength,
        leafletCount: p.leaflets, leafletLength: p.leafletLength, leafletWidth: p.leafletWidth,
        droop: 1.55, leafletDroop: 0.5, trunkColor: 0x8d8872, leafColor: 0x2b6227, leafTipColor: 0x77a23c,
      });
      tintGeometry(palm, rng, { amount: 0.18, freq: 1.2, vertical: 3.5 });
      // Crownshaft: the smooth green sheath below the leaves (same lean curve as the stem).
      const dirA = mulberry32(seed)() * Math.PI * 2;
      const H = p.height, y0 = H - 0.85;
      const pts = [], radii = [];
      for (let i = 0; i <= 4; i++) {
        const y = y0 + (0.85 * i) / 4, t = y / H;
        pts.push({ x: Math.cos(dirA) * p.lean * t * t, y, z: Math.sin(dirA) * p.lean * t * t });
        radii.push([0.05, 0.075, 0.08, 0.07, 0.05][i]);
      }
      const b = new MeshBuilder();
      addTube(b, pts, radii, {
        sides: 7, color0: 0x6f9a44, color1: 0x93b85c, windFn: (q) => 0.3 * (q.y / H) ** 2, capEnd: false,
      });
      return merge([palm, b.build()]);
    },
    params: (i) => ({
      height: HEIGHTS[i], lean: 0.25 + i * 0.2, leaves: 9, leafLength: 2.3 + i * 0.35, leaflets: 17,
      leafletLength: 0.55, leafletWidth: 0.05,
    }),
    farParams: (p) => (i) => ({ ...p(i), leaves: 6, leaflets: 8, leafletWidth: 0.1 }),
    variants: HEIGHTS.length, seed: 41, lodDistance: 45, cullDistance: 130,
  });

  // Grove centres, then 2-4 palms of mixed age around each.
  const patch = makeNoise2D(411);
  const centres = place(env, {
    count: 110, rng: 7101, minSpacing: 7, slopeMax: 0.7,
    densityAt: (x, z) => {
      const n = patch(x * 0.04 + 3, z * 0.04) * 0.5 + 0.5;
      return (0.2 + 0.8 * smooth(0.35, 0.7, n)) * (0.5 + 0.5 * env.closedness(x, z));
    },
    avoid: (x, z) => env.blocked(x, z, 2.2, 2.6) || env.viewD(x, z) < 2.0,
  });
  const rng = mulberry32(7202);
  const palms = [];
  for (const c of centres) {
    const n = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, r = i === 0 ? 0 : 1.2 + rng() * 3.2;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (env.blocked(x, z, 2.2, 2.6) || env.viewD(x, z) < 2.0) continue;
      const young = rng() < 0.45;
      const s = young ? 0.28 + rng() * 0.3 : 0.75 + rng() * 0.4;
      const t = makeTransform(env.groundAt, x, z, { yaw: rng() * 6.28, scale: s, rand: rng() });
      palms.push(t);
    }
  }
  settle(palms, env.groundAt, 0.3, 0.05);

  const { material, depth } = makeMaterial({
    translucency: 0.7, wind: { strength: 0.35, frequency: 0.8, flutter: 0.3 },
  });
  const layer = makeLayer(species, palms, material, { cellSize: 128, depth });
  return { layers: [layer], count: palms.length };
}
