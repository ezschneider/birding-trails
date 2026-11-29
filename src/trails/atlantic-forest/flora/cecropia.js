import { createBranchingTree, createSpecies, addLeaf, MeshBuilder, tileRect } from '../../../engine/flora-kit/index.js';
import { addTube, frame, range } from '../../../engine/flora-kit/builder.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { makeFoliage, makeLayer, place, settle, merge, smooth, tintGeometry, makeTransform } from './common.js';

const SIZES = [
  { height: 7.5, radius: 0.1, arms: 6, armLength: 3.0 },
  { height: 10, radius: 0.13, arms: 7, armLength: 3.6 },
  { height: 12.5, radius: 0.16, arms: 8, armLength: 4.2 },
];

/**
 * Embaúba (Cecropia): pale straight trunk on stilt roots, candelabra arms and huge palmate leaves
 * on long petioles. Leaf undersides are silvery (back faces blended toward grey-white).
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildCecropias(env) {
  const species = createSpecies({
    generator: (rng, p) => {
      const tree = createBranchingTree(rng, {
        height: p.height, trunkRadius: p.radius, lean: 0.5, candelabra: { arms: p.arms, armLength: p.armLength, fork: false },
        barkColor: 0xb2ad98, barkTipColor: 0x9a9c76, atlas: { tile: 'palmate' },
        leafCluster: (b, tip, dir, r, wind) => {
          for (let i = 0; i < p.perTip; i++) {
            const yaw = r() * Math.PI * 2, pit = range(r, 0.5, 1.1), pl = range(r, 0.6, 1.1);
            const px = tip.x + Math.cos(yaw) * Math.cos(pit) * pl;
            const pz = tip.z + Math.sin(yaw) * Math.cos(pit) * pl;
            const py = tip.y + Math.sin(pit) * pl;
            addTube(b, [{ x: tip.x, y: tip.y, z: tip.z }, { x: px, y: py, z: pz }], [0.016, 0.012],
              { sides: 3, color0: 0x8a8f5a, color1: 0x8a8f5a, windFn: () => wind, capEnd: false });
            // Palmate leaf lying nearly flat around the petiole tip, edges drooping.
            b.withMatrix(frame(px, py, pz, -yaw + range(r, -0.5, 0.5), range(r, -0.12, 0.18)), () =>
              addLeaf(b, {
                shape: 'palmate', length: range(r, 0.8, 1.1), atlas: { tile: 'palmate' }, fan: 3, curl: 0.14,
                color: 0x3f7a2a, tipColor: 0x86b040, wind0: Math.min(0.95, wind + 0.1), wind1: 1, jitter: 0.1,
              }, r));
          }
        },
      });
      tintGeometry(tree, rng, { amount: 0.12, freq: 1.4, vertical: 5 });
      // Stilt roots fan out from the lower trunk.
      const b = new MeshBuilder();
      b.uvRemap = tileRect('solid');
      const n = 4 + Math.floor(rng() * 3), a0 = rng() * 6.28;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * Math.PI * 2 + range(rng, -0.3, 0.3), cx = Math.cos(a), cz = Math.sin(a);
        const reach = range(rng, 0.55, 0.9);
        addTube(b, [
          { x: cx * 0.05, y: 1.0, z: cz * 0.05 }, { x: cx * reach * 0.45, y: 0.55, z: cz * reach * 0.45 },
          { x: cx * reach, y: -0.12, z: cz * reach },
        ], [0.04, 0.034, 0.026], { sides: 4, color0: 0x8c7a5a, color1: 0x6f5f45, windFn: () => 0, capEnd: false });
      }
      return merge([tree, b.build()]);
    },
    params: (i) => ({ ...SIZES[i ? 2 : 1], perTip: 4 }),
    farParams: (p) => (i) => ({ ...p(i), perTip: 2 }),
    impostorParams: (p) => (i) => ({ ...p(i), perTip: 1, arms: 4 }),
    variants: 2, seed: 51, lodDistance: 35, cullDistance: 100,
  });

  // Pioneer: clusters in light gaps, on stream banks and along trail margins.
  const patch = makeNoise2D(511);
  const transforms = place(env, {
    count: 150, rng: 8101, minSpacing: 5, scaleRange: [0.85, 1.25], tiltRandom: 0.05, slopeMax: 0.8,
    densityAt: (x, z) => {
      const gap = 1 - env.closedness(x, z);
      const n = patch(x * 0.07, z * 0.07 + 20) * 0.5 + 0.5;
      const edge = 1 - smooth(2.5, 9, env.trailD(x, z));
      return Math.min(1, 0.16 + 0.7 * gap + 0.45 * env.riparian(x, z) * smooth(0.3, 0.6, n) + 0.22 * edge * smooth(0.5, 0.8, n));
    },
    avoid: (x, z) => env.blocked(x, z, 2.4, 2.8) || env.viewD(x, z) < 2.4,
  });
  const fr = mulberry32(8202);
  for (const v of [0, 1, 4]) {
    for (const p of env.focus(v, 1, fr, 2.6, 3.0)) transforms.push(makeTransform(env.groundAt, p.x, p.z, { yaw: fr() * 6.28, scale: 1.05 + fr() * 0.2, rand: fr() }));
  }
  settle(transforms, env.groundAt, 0.8, 0.1);

  const material = makeFoliage(env, {
    translucency: 0.45, underside: { color: 0xd9e2d6, amount: 0.9 }, wind: { strength: 0.4, frequency: 0.8, flutter: 0.3 },
  });
  const layer = makeLayer(species, transforms, material, { cellSize: 200 });
  return { layers: [layer], count: transforms.length };
}
