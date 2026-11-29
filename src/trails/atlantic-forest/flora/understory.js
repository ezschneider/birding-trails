import {
  createFernCrown, createGroundCluster, createBranchingTree, createGrassTuft, createSpecies, addLeaf, MeshBuilder,
} from '../../../engine/flora-kit/index.js';
import { addTube, frame, range } from '../../../engine/flora-kit/builder.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeMaterial, makeLayer, place, settle, merge, smooth, makeTransform } from './common.js';

/** Moves a geometry to (x, z) with a yaw and uniform scale. */
const put = (g, x, z, yaw = 0, s = 1) => g.applyMatrix4(frame(x, 0, z, yaw, 0, 0, s));

const fern = (rng, len, fronds, pinnae) => createFernCrown(rng, {
  frondCount: fronds, trunkHeight: 0, pitchRange: [1.0, 0.15],
  frond: { length: len * range(rng, 0.9, 1.15), pinnaCount: pinnae, pinnaLength: len * 0.3, pinnaWidth: len * 0.07, bend: 1.6, color: 0x2f6a2c, tipColor: 0x6f9f3d },
});
const sapling = (rng, h) => createBranchingTree(rng, {
  height: h * range(rng, 0.85, 1.15), trunkRadius: 0.03, lean: 0.3, levels: 2, branchCount: 2, crownStart: 0.4,
  crownLength: h * 0.4, spread: 0.9, upBias: 0.4, barkColor: 0x5a4a38, barkTipColor: 0x4a5a30,
  leaf: { shape: 'oval', size: 0.3, count: 4, spread: 0.45, color: 0x2f6a2c, tipColor: 0x7aa642 },
});

/** Ground (~0.5 m), mid (~1.5 m) and shrub/sapling (~4 m) layers. */
const PARTS = {
  fern: (rng) => fern(rng, 1.0, 5, 6),
  smallfern: (rng) => fern(rng, 0.55, 6, 6),
  broadleaf: (rng) => createGroundCluster(rng, {
    count: 6, size: range(rng, 0.4, 0.55), stemHeight: range(rng, 0.35, 0.6), radius: 0.2,
    shape: rng() < 0.5 ? 'oval' : 'paddle', color: 0x2a5a2c, tipColor: 0x5f9440,
  }),
  bigleaf: (rng) => createGroundCluster(rng, {
    count: 5, size: range(rng, 0.8, 1.1), stemHeight: range(rng, 0.9, 1.4), radius: 0.3,
    shape: rng() < 0.5 ? 'oval' : 'paddle', color: 0x24522a, tipColor: 0x5a9040,
  }),
  sapling: (rng) => sapling(rng, 2.2),
  tallsapling: (rng) => sapling(rng, 4.2),
  grass: (rng) => createGrassTuft(rng, { bladeCount: 14, height: range(rng, 0.45, 0.7), radius: 0.12, bend: 0.5, color: 0x356a2a, tipColor: 0x93ad48 }),
};

const MIXES = [
  ['fern', 'smallfern', 'broadleaf', 'grass'],
  ['bigleaf', 'bigleaf', 'fern', 'broadleaf', 'grass'],
  ['tallsapling', 'sapling', 'fern', 'bigleaf', 'grass'],
];
const FRINGE = [
  { mix: ['smallfern', 'grass', 'broadleaf'], r: 0.55 },
  { mix: ['smallfern', 'smallfern', 'grass'], r: 0.55 },
];

/** Heliconia shoot: arching stem, two-ranked paddle leaves, red-and-gold bracts. */
function createHeliconia(rng, p) {
  const b = new MeshBuilder();
  const shoots = p.shoots;
  for (let s = 0; s < shoots; s++) {
    const a = rng() * 6.28, r = rng() * 0.25;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const H = range(rng, 1.5, 2.3) * p.size, lean = range(rng, 0.1, 0.35), la = rng() * 6.28;
    const pts = [], rad = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      pts.push({ x: bx + Math.cos(la) * lean * t * t, y: H * t, z: bz + Math.sin(la) * lean * t * t });
      rad.push(0.022 * (1 - 0.5 * t));
    }
    addTube(b, pts, rad, { sides: 4, color0: 0x4f7a34, color1: 0x6c9a3c, windFn: (q, t) => 0.35 * t * t, capEnd: false });
    const nl = 5 + Math.floor(rng() * 2);
    for (let i = 0; i < nl; i++) {
      const t = 0.3 + 0.7 * (i / nl), k = Math.min(3, Math.floor(t * 4)), f = t * 4 - k;
      const q0 = pts[k], q1 = pts[Math.min(4, k + 1)];
      const x = q0.x + (q1.x - q0.x) * f, y = q0.y + (q1.y - q0.y) * f, z = q0.z + (q1.z - q0.z) * f;
      b.withMatrix(frame(x, y, z, la + (i % 2 ? Math.PI : 0) + range(rng, -0.3, 0.3), 0.85 - t * 0.45), () =>
        addLeaf(b, {
          shape: 'paddle', length: range(rng, 0.7, 1.0) * p.size, width: 0.26 * p.size, segments: 4, curl: 0.3, fold: 0.15,
          color: 0x2f7230, tipColor: 0x73a83e, wind0: 0.3 + 0.5 * t, wind1: 1, jitter: 0.1,
        }, rng));
    }
    if (rng() < 0.55) {
      // Inflorescence: zig-zag boat-shaped bracts on a red axis.
      const top = pts[4], nb = 7 + Math.floor(rng() * 3), hang = p.hanging;
      for (let i = 0; i < nb; i++) {
        const u = i / nb;
        const ax = top.x + (hang ? Math.cos(la) * 0.34 * u : 0), az = top.z + (hang ? Math.sin(la) * 0.34 * u : 0);
        const ay = top.y + (hang ? -0.55 * u * u + 0.2 * u : 0.1 + 0.075 * i);
        const yaw = la + (i % 2 ? Math.PI : 0);
        b.withMatrix(frame(ax, ay, az, yaw, hang ? -0.75 : 0.95), () =>
          addLeaf(b, {
            shape: 'oval', length: 0.22 * (1 - 0.25 * u) * p.size, width: 0.085 * p.size, segments: 2, curl: 0.1, fold: 0.5,
            color: p.bract, tipColor: p.bractTip, wind0: 0.5, wind1: 0.8, jitter: 0.06,
          }, rng));
      }
    }
  }
  return b.build();
}

/**
 * Understory: mixed ground-plant patches (ferns, broad-leaf plants, saplings, sedges) plus
 * heliconias with red bracts, concentrated on the stream banks and light gaps.
 * @param {ReturnType<import('./env.js').createEnv>} env
 */
export function buildUnderstory(env) {
  const make = (mix, radius) => (rng) => merge(mix.map((name) => {
    const g = PARTS[name](rng);
    const a = rng() * 6.28, r = Math.sqrt(rng()) * radius;
    return put(g, Math.cos(a) * r, Math.sin(a) * r, rng() * 6.28, range(rng, 1.0, 1.35));
  }));
  const patches = createSpecies({
    generator: (rng, p) => make(p.mix, 1.4)(rng),
    params: (i) => ({ mix: MIXES[i] }),
    variants: MIXES.length, seed: 61, cullDistance: 28,
  });
  const clump = makeNoise2D(611);
  const pTransforms = place(env, {
    count: 2600, rng: 9201, minSpacing: 2.1, scaleRange: [0.9, 1.3], alignToNormal: 0.3, slopeMax: 1.0,
    densityAt: (x, z) => {
      const n = clump(x * 0.09, z * 0.09 + 5) * 0.5 + 0.5;
      const gap = 1 - env.closedness(x, z);
      return Math.min(1, 0.55 + 0.4 * smooth(0.3, 0.7, n) + 0.4 * gap + 0.3 * env.riparian(x, z));
    },
    avoid: (x, z) => env.blocked(x, z, 2.3, 2.3) || env.viewD(x, z) < 3.2,
  });
  settle(pTransforms, env.groundAt, 0.6, 0.03);

  // Fringe: small plants right up to the trail edge (the walkable corridor itself stays clear).
  const fringe = createSpecies({
    generator: (rng, p) => make(p.mix, p.r)(rng),
    params: (i) => FRINGE[i],
    variants: FRINGE.length, seed: 63, cullDistance: 30,
  });
  const fT = place(env, {
    count: 3200, rng: 9401, minSpacing: 0.8, scaleRange: [0.8, 1.3], alignToNormal: 0.4,
    densityAt: (x, z) => 0.95 * (1 - smooth(3.5, 6, env.trailD(x, z))),
    avoid: (x, z) => env.blocked(x, z, 1.35, 2.0) || env.viewD(x, z) < 1.2 || env.trailD(x, z) > 6.5,
  });
  settle(fT, env.groundAt, 0.4, 0.03);

  const hel = createSpecies({
    generator: createHeliconia,
    params: (i) => (i === 0
      ? { shoots: 4, size: 1, hanging: false, bract: 0xc8281c, bractTip: 0xf09a20 }
      : { shoots: 3, size: 1.15, hanging: true, bract: 0xb81c1c, bractTip: 0xe8c42a }),
    variants: 2, seed: 62, cullDistance: 55,
  });
  const hTransforms = place(env, {
    count: 900, rng: 9301, minSpacing: 2.2, scaleRange: [0.85, 1.3], slopeMax: 0.9,
    densityAt: (x, z) => {
      const n = clump(x * 0.06 + 40, z * 0.06) * 0.5 + 0.5;
      return Math.min(1, (0.2 + 0.9 * env.riparian(x, z) * smooth(0.2, 0.5, n) + 0.7 * (1 - env.closedness(x, z)) * smooth(0.3, 0.55, n)
        + 0.35 * smooth(0.5, 0.7, n)) * smooth(1.6, 3.2, env.trailD(x, z)));
    },
    avoid: (x, z) => env.blocked(x, z, 1.7, 2.3) || env.viewD(x, z) < 3.2,
  });
  const fr = mulberry32(9502);
  for (let v = 0; v < 5; v++) {
    for (const p of env.focus(v, 3, fr, 1.8, 2.4)) hTransforms.push(makeTransform(env.groundAt, p.x, p.z, { yaw: fr() * 6.28, scale: 1 + fr() * 0.3, rand: fr() }));
  }
  settle(hTransforms, env.groundAt, 0.4, 0.03);

  const mat = makeMaterial({ translucency: 0.7, wind: { strength: 0.22, frequency: 1.0, flutter: 0.35 } });
  const layers = [
    makeLayer(patches, pTransforms, mat.material, { cellSize: 48, depth: mat.depth }),
    makeLayer(fringe, fT, mat.material, { cellSize: 48, depth: mat.depth }),
    makeLayer(hel, hTransforms, mat.material, { cellSize: 128, depth: mat.depth }),
  ];
  return { layers, count: pTransforms.length + fT.length + hTransforms.length };
}
