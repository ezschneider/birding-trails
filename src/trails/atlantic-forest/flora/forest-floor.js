import * as THREE from 'three';
import {
  createFernCrown, createRock, createSpecies, MeshBuilder, tileRect, tileU, tileV,
} from '../../../engine/flora-kit/index.js';
import { addTube, frame, range } from '../../../engine/flora-kit/builder.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeFoliage, makeMaterial, makeLayer, makeBakedLayer, place, settle, merge, makeTransform, smooth, tintGeometry, groundNormal } from './common.js';

const PALETTES = [
  [0x8a6034, 0x9a703a, 0x6b4a2a, 0xa88044, 0x5a4a26],
  [0xb08c4c, 0x9a8a3c, 0x7a6a30, 0xc09a58, 0x6b5a2a],
  [0x4a3a22, 0x5e4a2a, 0x3f4a24, 0x7a5a34, 0x2f3a1e],
];

/**
 * Forest floor: leaf-litter patches with seedlings (covers the bare ground near the camera),
 * exposed buttress roots around trunk bases and mossy boulders (mostly along the stream).
 * @param {ReturnType<import('./env.js').createEnv>} env
 * @param {{x:number,y:number,z:number,radius:number,scale:number}[]} trees
 */
export function buildForestFloor(env, trees) {
  // 1. Litter: flat textured cards baked per 40 m cell. Every card corner is sampled on the terrain, so the litter is
  //    flush with the ground (no floating discs), shaded with the ground normal and tinted toward the ground colour.
  const noise = makeNoise2D(711);
  const CELL = 60;
  const lt = place(env, {
    count: 2600, rng: 10101, minSpacing: 1.9, scaleRange: [0.8, 1.3], alignToNormal: 1,
    zoneDensity: { near: 1, mid: 0 },
    densityAt: (x, z) => {
      const d = env.trailD(x, z);
      const n = noise(x * 0.1, z * 0.1) * 0.5 + 0.5;
      return (0.8 + 0.2 * n) * (d < 1.0 ? 0.55 : 1);
    },
    avoid: (x, z) => env.streamD(x, z) < 1.8 || env.bridgeD(x, z) < 2.5,
  });
  const pals = PALETTES.map((p) => p.map((c) => new THREE.Color(c)));
  const gc = new THREE.Color(), tmp = new THREE.Color();
  const lr = mulberry32(10150);
  const builders = new Map();
  const nrm = new THREE.Vector3();
  const card = (b, cx, cz, size, yaw, tile, color, lift, mix) => {
    const rect = tileRect(tile);
    const ca = Math.cos(yaw), sa = Math.sin(yaw), h = size / 2;
    env.terrain.colorAt?.(cx, cz, 0, 0.2, gc);
    tmp.copy(color).lerp(gc, mix).multiplyScalar(0.92);
    nrm.copy(groundNormal(env.groundAt, cx, cz, 0.6));
    const ids = [];
    [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].forEach(([u, v, s, t]) => {
      const x = cx + (u * h) * ca - (v * h) * sa, z = cz + (u * h) * sa + (v * h) * ca;
      const id = b.vert(x, env.groundAt(x, z) + lift, z, tmp, tileU(rect, s), tileV(rect, t), 0, true);
      b.setNormal(id, nrm.x, nrm.y, nrm.z);
      ids.push(id);
    });
    b.quad(ids[0], ids[3], ids[2], ids[1]);
  };
  const seedlingAt = [];
  for (let n = 0; n < lt.length; n++) {
    const t = lt[n], key = Math.floor(t.x / CELL) + ',' + Math.floor(t.z / CELL);
    let b = builders.get(key);
    if (!b) { b = new MeshBuilder(); builders.set(key, b); }
    const pal = pals[Math.floor(lr() * pals.length)], R = 1.7 * t.sx;
    for (let i = 0; i < 6; i++) {
      const a = lr() * 6.28, r = Math.sqrt(lr()) * R;
      card(b, t.x + Math.cos(a) * r, t.z + Math.sin(a) * r, range(lr, 0.8, 1.4), lr() * 6.28, 'twig', pal[Math.floor(lr() * pal.length)], 0.03 + i * 0.0012, 0.3);
    }
    for (let i = 0; i < 3; i++) {
      const a = lr() * 6.28, r = Math.sqrt(lr()) * R * 0.9;
      card(b, t.x + Math.cos(a) * r, t.z + Math.sin(a) * r, range(lr, 0.5, 0.9), lr() * 6.28, 'clusterFine', new THREE.Color(lr() < 0.5 ? 0x3f6a2a : 0x56782f), 0.045 + i * 0.0012, 0.2);
    }
    if (lr() < 0.55) seedlingAt.push({ x: t.x + (lr() - 0.5) * 1.2, z: t.z + (lr() - 0.5) * 1.2, a: lr() * 6.28, s: range(lr, 0.8, 1.3), r: lr() });
  }
  const cellGeos = new Map();
  for (const [key, b] of builders) cellGeos.set(key, [b.build({ mirrorCards: false })]);
  const litMat = makeFoliage(env, { translucency: 0.2, wind: null });
  litMat.polygonOffset = true; litMat.polygonOffsetFactor = -1; litMat.polygonOffsetUnits = -1;

  // Seedling fern clumps scattered through the litter (instanced, near only).
  const seedlings = createSpecies({
    generator: (rng, p) => {
      const parts = [];
      for (let i = 0; i < p.n; i++) {
        const a = rng() * 6.28, r = Math.sqrt(rng()) * 0.5;
        const g = createFernCrown(rng, {
          frondCount: 5, trunkHeight: 0, pitchRange: [0.9, 0.2],
          frond: { length: range(rng, 0.35, 0.6), pinnaCount: 4, pinnaLength: 0.12, bend: 1.5, color: 0x3a7030, tipColor: 0x86b04a, atlas: { tile: 'pinnate' } },
        });
        parts.push(g.applyMatrix4(frame(Math.cos(a) * r, 0, Math.sin(a) * r, rng() * 6.28)));
      }
      return merge(parts);
    },
    params: () => ({ n: 3 }),
    variants: 1, seed: 71, cullDistance: 26,
  });
  const seedT = seedlingAt.map((s) => {
    const t = makeTransform(env.groundAt, s.x, s.z, { yaw: s.a, scale: s.s, rand: s.r, align: 0.8 });
    t.y -= 0.01;
    return t;
  });
  const seedMat = makeFoliage(env, { translucency: 0.4, wind: { strength: 0.12, frequency: 1.0, flutter: 0.3 } });

  // 2. Exposed roots radiating from trunk bases.
  const roots = createSpecies({
    generator: (rng) => {
      const b = new MeshBuilder();
      const n = 3 + Math.floor(rng() * 2);
      const a0 = rng() * 6.28;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * 6.28 + range(rng, -0.4, 0.4), len = range(rng, 2.2, 4.2), w = range(rng, 0.7, 1.2);
        const pts = [], rad = [];
        for (let k = 0; k <= 7; k++) {
          const t = k / 7, r = 0.55 + t * len, wig = Math.sin(t * 5 + i) * 0.25 * t;
          const ang = a + wig / Math.max(1, r);
          pts.push({ x: Math.cos(ang) * r, y: 0.3 * (1 - t) + 0.07 * Math.sin(t * 9 + i) - 0.5 * t * t, z: Math.sin(ang) * r });
          rad.push((0.17 * (1 - t) + 0.03) * w);
        }
        addTube(b, pts, rad, { sides: 6, color0: 0x4a3d2e, color1: 0x3c3226, windFn: () => 0, capEnd: false });
      }
      return tintGeometry(b.build(), rng, { amount: 0.22, freq: 2.5, vertical: 1 });
    },
    variants: 1, seed: 72, cullDistance: 40,
  });
  const rr = mulberry32(10202);
  const rt = [];
  for (const t of trees) {
    if (env.trailD(t.x, t.z) > 28 || t.variant === 0) continue;
    for (let i = 0; i < 2; i++) {
      if (rr() > 0.7 * env.k + 0.2) continue;
      rt.push(makeTransform(env.groundAt, t.x, t.z, { yaw: rr() * 6.28, scale: t.scale * range(rr, 0.8, 1.05), align: 0.9, rand: rr(), y: t.y + 0.1 }));
    }
  }
  const rootMat = makeMaterial({ wind: null, moss: { color: 0x4f6e2a, amount: 0.7, upFacing: 0.1 } });

  // 3. Mossy boulders, clustered on the stream banks and steeper ground.
  const rocks = createSpecies({
    generator: (rng, p) => createRock(rng, { radius: p.radius, roughness: 0.3, flatten: 0.7, detail: 2, color: 0x6c695f, mossColor: 0x56762f, mossAmount: 0.45 }),
    params: (i) => ({ radius: [0.5, 0.95][i] }),
    variants: 2, seed: 73, cullDistance: 65,
  });
  const rockT = place(env, {
    count: 320, rng: 10301, minSpacing: 3, scaleRange: [0.6, 1.5], alignToNormal: 0.3, tiltRandom: 0.2,
    densityAt: (x, z) => Math.min(1, 0.12 + 0.9 * env.riparian(x, z) * (noise(x * 0.2 + 9, z * 0.2) * 0.5 + 0.7)),
    avoid: (x, z) => env.trailD(x, z) < 1.7 || env.streamD(x, z) < 1.6 || env.bridgeD(x, z) < 4 || env.viewD(x, z) < 3.2,
  });
  settle(rockT, env.groundAt, 0.5, 0.0);
  const rockMat = makeMaterial({ standard: true, wind: null, moss: { color: 0x56762f, amount: 0.55, upFacing: 0.25 } });

  const layers = [
    makeBakedLayer(cellGeos, CELL, litMat, 30),
    makeLayer(seedlings, seedT, seedMat, { single: true, receive: true }),
    makeLayer(roots, rt, rootMat.material, { single: true, receive: true }),
    makeLayer(rocks, rockT, rockMat.material, { single: true, receive: true }),
  ];
  return { layers, count: lt.length + rt.length + rockT.length };
}

void THREE; void smooth;
