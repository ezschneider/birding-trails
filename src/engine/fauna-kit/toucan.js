import * as THREE from 'three';
import { loft, merge, smooth, hash3, col } from './loft.js';
import { createPasserine } from './passerine.js';

/**
 * @typedef {object} BillParams  all lengths in metres, in the head frame (head radius 0.0155 scales it)
 * @property {number} [length=0.1] bill length from the face
 * @property {number} [depth=0.026] total bill height at the base
 * @property {number} [width=0.02] bill width at the base
 * @property {number} [drop=0.012] downward curvature of the tip
 * @property {string|number} [upper='#f0ead2'] upper mandible
 * @property {string|number} [lower='#16120f'] lower mandible
 * @property {string|number} [culmen='#17130f'] thin ridge line along the top of the upper mandible
 * @property {string|number} [tomium='#17130f'] serrated cutting-edge marks along the upper mandible
 * @property {string|number} [base='#17130f'] dark rim where the bill meets the face
 */

/**
 * Builds a toucan-type perched bird: a `createPasserine` body (upright posture, long tail) plus a large two-coloured
 * bill that is a child mesh of the head (so it follows every head movement; 6 draw calls in total).
 * Accepts every `createPasserine` parameter plus `bill`. Facing +Z, origin = perch contact point.
 * Use `createIdleAnimator` / `animate` with `tossInterval` for the characteristic bill toss.
 * @param {() => number} rng
 * @param {import('./passerine.js').PasserineParams & {bill?: BillParams}} [params]
 * @returns {ReturnType<typeof createPasserine>}
 */
export function createToucan(rng, params = {}) {
  const { bill = {}, ...rest } = params;
  const base = createPasserine(rng, { ...rest, head: { beakLength: 0.003, beakDepth: 0.004, beakWidth: 0.004, ...(rest.head || {}) } });
  const B = {
    length: 0.1, depth: 0.026, width: 0.02, drop: 0.012,
    upper: '#faf4dc', lower: '#16120f', culmen: '#17130f', tomium: '#17130f', base: '#17130f', ...bill,
  };
  const head = base.parts.head;
  const S = base.size;
  const hs = base.params.head.radius / 0.0155;
  const z0 = 0.012 * hs, y0 = 0.0092 * hs;
  const L = B.length, hD = B.depth * 0.5, hW = B.width * 0.5;
  const cU = col(B.upper), cL = col(B.lower), cC = col(B.culmen), cT = col(B.tomium), cB = col(B.base);
  const us = [0, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 1];
  const ryU = [0.5, 0.52, 0.5, 0.45, 0.38, 0.3, 0.2, 0.1, 0.03];
  const rxU = [0.55, 0.57, 0.56, 0.5, 0.42, 0.32, 0.22, 0.12, 0.05];
  const spine = (u, off) => [0, y0 + off - B.drop * u * u * u, z0 + L * u];
  const upperNodes = us.map((u, i) => ({ p: spine(u, hD * 0.15), rx: hW * rxU[i] * 2, ry: hD * ryU[i] * 1.5 }));
  const lowerNodes = us.map((u, i) => ({ p: spine(u * 0.94, -hD * (0.95 - 0.5 * u)), rx: hW * rxU[i] * 1.7, ry: hD * ryU[i] * 1.0 }));
  const upper = loft(upperNodes, {
    segments: 20, caps: 0.4, power: 2.6, vScale: 20, uRepeat: 2,
    color: (out, info) => {
      const t = info.t, sx = info.sx, sy = info.sy;
      out.copy(cU);
      out.lerp(cC, smooth(0.45, 0.75, sy) * smooth(0.34, 0.18, Math.abs(sx)) * smooth(0.04, 0.12, t) * 0.95);
      const tooth = Math.floor(t * 26) % 2 === 0 ? 1 : 0.35;
      out.lerp(cT, smooth(-0.45, -0.75, sy) * smooth(0.12, 0.2, t) * (1 - smooth(0.92, 0.98, t)) * tooth * 0.9);
      out.lerp(cB, 1 - smooth(0.0, 0.13, t));
      out.multiplyScalar(1 + (hash3(info.x * 700, info.y * 700, info.z * 700, 5) - 0.5) * 0.06);
    },
  });
  const lower = loft(lowerNodes, {
    segments: 16, caps: 0.4, power: 2.4, vScale: 20, uRepeat: 2,
    color: (out, info) => { out.copy(cL); out.multiplyScalar(1 + (hash3(info.x * 700, info.y * 700, info.z * 700, 6) - 0.5) * 0.08); },
  });
  const geo = merge([upper, lower]);
  geo.scale(S, S, S);
  const mesh = new THREE.Mesh(geo, head.material);
  mesh.name = 'bill';
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  head.add(mesh);

  const dispose = base.dispose;
  base.dispose = () => { geo.dispose(); dispose(); };
  base.kind = 'passerine';
  base.parts.bill = mesh;
  base.length += B.length;
  const box = new THREE.Box3().setFromObject(base.object);
  base.height = box.max.y;
  return base;
}
