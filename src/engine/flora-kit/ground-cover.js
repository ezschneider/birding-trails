import { MeshBuilder, toRng, toColor, frame, range, addTube } from './builder.js';
import { addLeaf } from './leaf.js';

/**
 * @typedef {object} LitterParams
 * @property {number} [radius=0.7] patch radius (m)
 * @property {number} [count=28] leaf cards
 * @property {number} [size=0.13] mean leaf length (m)
 * @property {import('./leaf.js').LeafShape} [shape='oval']
 * @property {import('./builder.js').ColorLike[]} [colors] palette picked per leaf (browns by default)
 */

/**
 * Leaf-litter patch: small cards lying almost flat just above y=0.
 * aWindWeight is 0 everywhere (static).
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {LitterParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createLitterPatch(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const R = p.radius ?? 0.7, n = p.count ?? 28, size = p.size ?? 0.13;
  const palette = (p.colors || [0x6b4a2a, 0x7d5a30, 0x4f3a22, 0x8a6a3a, 0x5a5028]).map(toColor);
  const b = new MeshBuilder();
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * R;
    const c = palette[Math.floor(rng() * palette.length)];
    b.withMatrix(frame(Math.cos(a) * r, 0.012 + rng() * 0.02, Math.sin(a) * r, rng() * Math.PI * 2, range(rng, -0.08, 0.12), range(rng, -0.1, 0.1)), () =>
      addLeaf(b, {
        shape: p.shape || 'oval', length: size * range(rng, 0.6, 1.4), width: size * range(rng, 0.35, 0.6),
        segments: 2, curl: 0.05, fold: 0.1, color: c, tipColor: c, wind0: 0, wind1: 0, jitter: 0.15,
      }, rng));
  }
  return b.build();
}

/**
 * @typedef {object} ClusterParams
 * @property {number} [count=5] leaves
 * @property {number} [size=0.14] leaf length (m)
 * @property {number} [stemHeight=0.12] stem length (m); 0 = leaves directly on the ground
 * @property {number} [radius=0.1] footprint radius (m)
 * @property {import('./leaf.js').LeafShape} [shape='oval']
 * @property {import('./builder.js').ColorLike} [color=0x3f7a35]
 * @property {import('./builder.js').ColorLike} [tipColor=0x6aa042]
 */

/**
 * Small ground plant cluster (clover/oxalis/seedling style): short stems with a leaf each.
 * aWindWeight: stems 0 -> 0.5, leaves 0.5 -> 1.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {ClusterParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createGroundCluster(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const n = p.count ?? 5, size = p.size ?? 0.14, sh = p.stemHeight ?? 0.12, R = p.radius ?? 0.1;
  const b = new MeshBuilder();
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * R;
    const sx = Math.cos(a) * r, sz = Math.sin(a) * r;
    const h = sh * range(rng, 0.7, 1.2);
    const yaw = a + range(rng, -0.6, 0.6);
    const lx = sx + Math.cos(yaw) * h * 0.4, lz = sz + Math.sin(yaw) * h * 0.4;
    if (h > 0.01) {
      addTube(b, [{ x: sx, y: 0, z: sz }, { x: lx, y: h, z: lz }], [0.004, 0.003],
        { sides: 3, color0: 0x4a6a30, color1: 0x4a6a30, windFn: (q, t) => 0.5 * t, capEnd: false });
    }
    b.withMatrix(frame(lx, h, lz, yaw + range(rng, -0.4, 0.4), range(rng, 0.1, 0.5)), () =>
      addLeaf(b, {
        shape: p.shape || 'oval', length: size * range(rng, 0.8, 1.2), width: size * 0.6, segments: 2, curl: 0.15,
        color: p.color ?? 0x3f7a35, tipColor: p.tipColor ?? 0x6aa042, wind0: 0.5, wind1: 1,
      }, rng));
  }
  return b.build();
}
