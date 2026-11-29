import { createPalm, createSpecies, MeshBuilder, tileRect } from '../../../engine/flora-kit/index.js';
import { addTube } from '../../../engine/flora-kit/builder.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeFoliage, makeLayer, place, settle, merge, makeTransform, smooth } from './common.js';

const HEIGHTS = [7, 11];

/**
 * Juçara palm (Euterpe edulis): slim straight stem with dark leaf-scar rings, a bright green
 * crownshaft and a crown of long drooping pinnate leaves. Grows in loose groves of mixed ages.
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildJucaraPalms(env) {
  const species = createSpecies({
    generator: (rng, p) => {
      const seed = Math.floor(rng() * 4294967295);
      const H = p.height;
      const palm = createPalm(seed, {
        height: H, trunkRadius: 0.012, lean: p.lean, leafCount: p.leaves, leafLength: p.leafLength,
        leafletCount: p.leaflets, leafletLength: p.leafletLength, leafletWidth: p.leafletWidth,
        droop: 2.0, leafletDroop: 0.5, trunkColor: 0x8d8872, leafColor: 0x2b6227, leafTipColor: 0x86b04a, atlas: { tile: 'pinnate' },
      });
      const dirA = mulberry32(seed)() * Math.PI * 2;
      const at = (y) => { const t = y / H; return { x: Math.cos(dirA) * p.lean * t * t, y, z: Math.sin(dirA) * p.lean * t * t }; };
      const b = new MeshBuilder();
      b.uvRemap = tileRect('solid');
      const wf = (q) => 0.3 * (q.y / H) ** 2;
      // Ringed stem: pale segments separated by dark leaf scars every 0.3 m.
      const top = H - 0.85;
      for (let y = 0; y < top; y += 0.45) {
        const y1 = Math.min(top, y + 0.39), r = 0.058 * (1.25 - 0.25 * Math.min(1, y / 1.2));
        addTube(b, [at(y), at(y1)], [r, r], { sides: 5, color0: 0x6b6853, color1: 0x74715b, windFn: wf, capEnd: false });
        if (y1 < top) addTube(b, [at(y1), at(Math.min(top, y + 0.45))], [r * 1.12, r * 1.12], { sides: 5, color0: 0x5c5744, color1: 0x5c5744, windFn: wf, capEnd: false });
      }
      // Crownshaft: smooth green sheath below the leaves.
      const pts = [], radii = [];
      for (let i = 0; i <= 4; i++) { pts.push(at(top + (0.85 * i) / 4)); radii.push([0.058, 0.085, 0.09, 0.078, 0.055][i]); }
      addTube(b, pts, radii, { sides: 6, color0: 0x6f9a44, color1: 0x93b85c, windFn: wf, capEnd: false });
      return merge([palm, b.build()]);
    },
    params: (i) => ({
      height: HEIGHTS[i], lean: 0.25 + i * 0.2, leaves: 7, leafLength: 3.0 + i * 0.3, leaflets: 12,
      leafletLength: 0.5, leafletWidth: 0.055,
    }),
    farParams: (p) => (i) => ({ ...p(i), leaves: 6, leaflets: 8 }),
    impostorParams: (p) => (i) => ({ ...p(i), leaves: 4, leaflets: 4 }),
    variants: 2, seed: 41, lodDistance: 26, impostorDistance: 60, cullDistance: 90,
  });

  const patch = makeNoise2D(411);
  const centres = place(env, {
    count: 130, rng: 7101, minSpacing: 7, slopeMax: 0.7,
    densityAt: (x, z) => {
      const n = patch(x * 0.04 + 3, z * 0.04) * 0.5 + 0.5;
      const near = 1 - smooth(6, 30, env.trailD(x, z));
      return (0.15 + 0.6 * smooth(0.35, 0.7, n) + 0.6 * near) * (0.5 + 0.5 * env.closedness(x, z));
    },
    avoid: (x, z) => env.blocked(x, z, 2.3, 2.6) || env.viewD(x, z) < 2.0,
  });
  const rng = mulberry32(7202);
  for (let v = 0; v < 5; v++) for (const p of env.focus(v, 1, rng, 2.4, 2.8)) centres.push({ x: p.x, z: p.z });
  const palms = [];
  for (const c of centres) {
    const n = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, r = i === 0 ? 0 : 1.2 + rng() * 3.0;
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (env.blocked(x, z, 2.3, 2.6) || env.viewD(x, z) < 2.0) continue;
      const young = rng() < 0.4;
      const s = young ? 0.3 + rng() * 0.3 : 0.75 + rng() * 0.4;
      palms.push(makeTransform(env.groundAt, x, z, { yaw: rng() * 6.28, scale: s, rand: rng() }));
    }
  }
  settle(palms, env.groundAt, 0.3, 0.05);

  const material = makeFoliage(env, { translucency: 0.7, wind: { strength: 0.35, frequency: 0.8, flutter: 0.3 } });
  const layer = makeLayer(species, palms, material, { cellSize: 200 });
  return { layers: [layer], count: palms.length };
}
