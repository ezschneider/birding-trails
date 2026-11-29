import { MeshBuilder, toRng, toColor, frame, range } from './builder.js';
import { addLeaf } from './leaf.js';

/**
 * @typedef {object} GrassParams
 * @property {number} [bladeCount=14]
 * @property {number} [height=0.35] blade length (m)
 * @property {number} [width=0.03] blade base width (m)
 * @property {number} [radius=0.08] radius of the tuft footprint (m)
 * @property {number} [bend=0.4] tip droop as a fraction of blade length
 * @property {import('./builder.js').ColorLike} [color=0x4f7a30] base colour
 * @property {import('./builder.js').ColorLike} [tipColor=0x9ab04a]
 */

/**
 * Grass tuft: tapered, bending blades fanning out from the origin.
 * aWindWeight: 0 at the blade base to 1 at the tip.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {GrassParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createGrassTuft(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const n = p.bladeCount ?? 14, H = p.height ?? 0.35, R = p.radius ?? 0.08;
  const b = new MeshBuilder();
  const c0 = toColor(p.color ?? 0x4f7a30), c1 = toColor(p.tipColor ?? 0x9ab04a);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * R;
    const pitch = range(rng, 1.0, 1.5);
    b.withMatrix(frame(Math.cos(a) * r, 0, Math.sin(a) * r, a + range(rng, -0.5, 0.5), pitch), () =>
      addLeaf(b, {
        shape: 'blade', length: H * range(rng, 0.6, 1.15), width: (p.width ?? 0.03) * range(rng, 0.8, 1.3),
        segments: 3, curl: (p.bend ?? 0.4) * range(rng, 0.6, 1.2), fold: 0.3, color: c0, tipColor: c1,
        wind0: 0, wind1: 1, jitter: 0.12,
      }, rng));
  }
  return b.build();
}
