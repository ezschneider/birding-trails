import { MeshBuilder, toRng, frame, range, addTube } from './builder.js';
import { addLeaf } from './leaf.js';

/**
 * @typedef {object} LianaParams
 * @property {{x:number,y:number,z:number}} from anchor A (world/local units)
 * @property {{x:number,y:number,z:number}} to anchor B
 * @property {number} [sag=1.2] vertical sag at the middle (m)
 * @property {number} [radius=0.04] cord radius (m)
 * @property {number} [segments=10]
 * @property {number} [wobble=0.15] sideways meander (m)
 * @property {import('./builder.js').ColorLike} [color=0x4a3b2a]
 * @property {{count?:number, size?:number, shape?:import('./leaf.js').LeafShape, color?:import('./builder.js').ColorLike, tipColor?:import('./builder.js').ColorLike}|null} [leaves]
 *   optional leaves hanging along the cord (null = none)
 */

/**
 * Tube along a sagging catenary-like curve between two points (liana / vine).
 * Positions are absolute: place the mesh at the origin, or pass anchors relative to
 * the mesh position. aWindWeight = sin(pi*t): anchored ends stay still, the middle sways.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {LianaParams} p
 * @returns {import('three').BufferGeometry}
 */
export function createLiana(rngOrSeed, p) {
  const rng = toRng(rngOrSeed);
  const A = p.from, B = p.to, sag = p.sag ?? 1.2, n = p.segments ?? 10, wob = p.wobble ?? 0.15;
  const dx = B.x - A.x, dz = B.z - A.z, dl = Math.hypot(dx, dz) || 1;
  const nx = -dz / dl, nz = dx / dl; // horizontal normal for the meander
  const ph = rng() * 6.28;
  const pts = [], radii = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const m = wob * Math.sin(Math.PI * t) * Math.sin(t * 7 + ph);
    pts.push({
      x: A.x + dx * t + nx * m,
      y: A.y + (B.y - A.y) * t - sag * 4 * t * (1 - t),
      z: A.z + dz * t + nz * m,
    });
    radii.push((p.radius ?? 0.04) * (1 - 0.3 * t) + 0.003);
  }
  const b = new MeshBuilder();
  const wf = (q, t) => Math.sin(Math.PI * t);
  addTube(b, pts, radii, { sides: 4, color0: p.color ?? 0x4a3b2a, color1: p.color ?? 0x4a3b2a, windFn: wf, capEnd: false });
  const lv = p.leaves;
  if (lv) {
    const cnt = lv.count ?? 8, size = lv.size ?? 0.25;
    for (let i = 0; i < cnt; i++) {
      const t = range(rng, 0.08, 0.92);
      const k = Math.min(n - 1, Math.floor(t * n)), f = t * n - k;
      const a = pts[k], c = pts[k + 1];
      const w = Math.sin(Math.PI * t);
      b.withMatrix(frame(a.x + (c.x - a.x) * f, a.y + (c.y - a.y) * f, a.z + (c.z - a.z) * f, rng() * 6.28, range(rng, -0.9, -0.2)), () =>
        addLeaf(b, {
          shape: lv.shape || 'oval', length: size, width: size * 0.55, segments: 3, curl: 0.2,
          color: lv.color ?? 0x3a7030, tipColor: lv.tipColor ?? 0x5a9a3a, wind0: w, wind1: Math.min(1, w + 0.25),
        }, rng));
    }
  }
  return b.build();
}
