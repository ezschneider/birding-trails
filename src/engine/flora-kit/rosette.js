import { MeshBuilder, toRng, toColor, frame, range } from './builder.js';
import { addLeaf } from './leaf.js';

/**
 * @typedef {object} RosetteParams
 * @property {number} [leafCount=18]
 * @property {number} [length=0.6] outer leaf length (m)
 * @property {number} [width=0.09] leaf width (m)
 * @property {number} [arch=0.35] tip droop as a fraction of length
 * @property {number} [spiral=2.39996] yaw step between successive leaves (golden angle)
 * @property {number} [innerPitch=1.25] pitch (rad) of the innermost, upright leaves
 * @property {number} [outerPitch=0.3] pitch (rad) of the outermost leaves
 * @property {{base?:import('./builder.js').ColorLike, tip?:import('./builder.js').ColorLike, center?:import('./builder.js').ColorLike}} [colors]
 * @property {'strap'|'blade'|'paddle'} [shape='strap']
 * @property {import('./leaf-atlas.js').AtlasRef} [atlas] textured leaves (default tile 'strap'); double-sided material required
 */

/**
 * Spiral rosette of strap leaves (bromeliad, agave, ground rosette). Origin at the base centre.
 * aWindWeight: 0.15 at leaf base, 1 at tips (outer leaves slightly more).
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {RosetteParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createRosette(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const n = p.leafCount ?? 18, L = p.length ?? 0.6, W = p.width ?? 0.09, arch = p.arch ?? 0.35;
  const spiral = p.spiral ?? 2.39996;
  const ip = p.innerPitch ?? 1.25, op = p.outerPitch ?? 0.3;
  const cols = p.colors || {};
  const base = toColor(cols.base ?? 0x3d6b30), tip = toColor(cols.tip ?? 0x6a8f3a);
  const center = toColor(cols.center ?? cols.base ?? 0x3d6b30);
  const b = new MeshBuilder();
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0; // 0 = innermost
    const pitch = ip + (op - ip) * t + range(rng, -0.08, 0.08);
    const len = L * (0.55 + 0.45 * t) * range(rng, 0.92, 1.08);
    const inner = Math.max(0, 1 - t * 2.2); // centre tint on the first ~45% of leaves
    const c0 = base.clone().lerp(center, inner);
    const c1 = tip.clone().lerp(center, inner * 0.8);
    b.withMatrix(frame(0, 0.02, 0, i * spiral + range(rng, -0.12, 0.12), pitch), () =>
      addLeaf(b, {
        shape: p.shape || 'strap', length: len, width: W * (0.8 + 0.4 * t), segments: 4,
        curl: arch * (0.4 + 0.6 * t), fold: 0.25, color: c0, tipColor: c1, wind0: 0.15, wind1: 1, atlas: p.atlas,
      }, rng));
  }
  return b.build({ mirrorCards: !p.atlas });
}
