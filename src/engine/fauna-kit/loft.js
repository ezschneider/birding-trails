import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Geometry helpers for procedural animals. Everything here runs at build time only (allocations are fine).
 * Coordinates are metres, +Z = forward, +Y = up, +X = lateral.
 */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/** Rotates v about the unit axis k by angle (Rodrigues). */
function rotAxis(v, k, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), kv = cross(k, v), kd = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
}

/** @param {number} e0 @param {number} e1 @param {number} x @returns {number} smoothstep in [0, 1] */
export function smooth(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

/** @param {number|string|THREE.Color} c @returns {THREE.Color} */
export function col(c) { return c instanceof THREE.Color ? c.clone() : new THREE.Color(c); }

/**
 * @typedef {object} LoftNode
 * @property {number[]} p centre of the ring `[x, y, z]`
 * @property {number} rx half extent along the ring's side axis (lateral for a body along Z)
 * @property {number} ry half extent along the ring's up axis
 */

/**
 * @typedef {object} LoftColorInfo
 * @property {number} t 0..1 along the spine (by arc length)
 * @property {number} s arc length in metres
 * @property {number} sx cos of the ring angle (+1 = side axis, lateral)
 * @property {number} sy sin of the ring angle (+1 = up axis / dorsal, -1 = ventral)
 * @property {number} x
 * @property {number} y
 * @property {number} z world-space position of the vertex (geometry frame)
 */

/**
 * Lofts a smooth closed tube through elliptical cross-sections (rotation-minimising frames, so bent limbs
 * and tails do not twist). Output is indexed with position, normal, uv (u around, v along * vScale) and color.
 * @param {LoftNode[]} nodes at least two rings along the spine
 * @param {object} [o]
 * @param {number} [o.segments=14] vertices around the ring
 * @param {number} [o.caps=0.8] rounded end caps (cap length as a fraction of the end radius; 0 leaves the ends open)
 * @param {number[]} [o.up=[0,1,0]] reference up axis for the first frame
 * @param {number} [o.power=2] superellipse exponent (2 = ellipse, 4 = rounded box)
 * @param {number} [o.bottom=1] scale of the lower half of each ring (flat-bottomed heads)
 * @param {number} [o.vScale=1] uv.v per metre of spine
 * @param {number} [o.uRepeat=1] uv.u repeats around the ring
 * @param {(out: THREE.Color, info: LoftColorInfo) => void} [o.color] per-vertex colour (default white)
 * @returns {THREE.BufferGeometry}
 */
export function loft(nodes, o = {}) {
  const segs = o.segments ?? 14;
  const capN = o.caps ?? 0.8;
  const n2 = 2 / (o.power ?? 2);
  const bottom = o.bottom ?? 1;
  const vScale = o.vScale ?? 1;
  const uRep = o.uRepeat ?? 1;
  const ref = o.up ?? [0, 1, 0];
  let list = nodes.map((n) => ({ p: n.p.slice(), rx: n.rx, ry: n.ry, apex: false }));

  if (capN > 0) {
    const PH = [Math.PI / 2, 1.08, 0.56]; // apex first, then two rings back to the end node
    const mk = (end, nb) => {
      const T = norm(sub(end.p, nb.p));
      const r = (end.rx + end.ry) * 0.5 * capN;
      return PH.map((ph, k) => ({
        p: [end.p[0] + T[0] * r * Math.sin(ph), end.p[1] + T[1] * r * Math.sin(ph), end.p[2] + T[2] * r * Math.sin(ph)],
        rx: end.rx * Math.cos(ph), ry: end.ry * Math.cos(ph), apex: k === 0,
      }));
    };
    // mk() returns [apex, mid, near]; the start keeps that order, the end needs the reverse.
    list = [...mk(list[0], list[1]), ...list, ...mk(list[list.length - 1], list[list.length - 2]).reverse()];
  }

  const N = list.length;
  const tang = list.map((_, i) => {
    const a = list[Math.max(0, i - 1)].p, b = list[Math.min(N - 1, i + 1)].p;
    return norm(sub(b, a));
  });
  const arc = new Float32Array(N);
  for (let i = 1; i < N; i++) arc[i] = arc[i - 1] + len(sub(list[i].p, list[i - 1].p));
  const total = arc[N - 1] || 1;

  let side = cross(ref, tang[0]);
  if (len(side) < 1e-4) side = cross([0, 0, 1], tang[0]);
  side = norm(side);
  let upv = cross(tang[0], side);

  const vc = (segs + 1) * N;
  const pos = new Float32Array(vc * 3), uv = new Float32Array(vc * 2), colr = new Float32Array(vc * 3);
  const out = new THREE.Color();
  const info = { t: 0, s: 0, sx: 0, sy: 0, x: 0, y: 0, z: 0 };
  for (let i = 0; i < N; i++) {
    if (i > 0) {
      const ax = cross(tang[i - 1], tang[i]), al = len(ax);
      if (al > 1e-6) {
        const ang = Math.atan2(al, dot(tang[i - 1], tang[i])), k = scl(ax, 1 / al);
        side = norm(rotAxis(side, k, ang));
        upv = norm(rotAxis(upv, k, ang));
      }
    }
    const n = list[i];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const cx = Math.cos(a), sy0 = Math.sin(a);
      const ex = Math.sign(cx) * Math.abs(cx) ** n2;
      let ey = Math.sign(sy0) * Math.abs(sy0) ** n2;
      if (ey < 0) ey *= bottom;
      const k = i * (segs + 1) + j;
      const x = n.p[0] + side[0] * n.rx * ex + upv[0] * n.ry * ey;
      const y = n.p[1] + side[1] * n.rx * ex + upv[1] * n.ry * ey;
      const z = n.p[2] + side[2] * n.rx * ex + upv[2] * n.ry * ey;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      uv[k * 2] = (j / segs) * uRep; uv[k * 2 + 1] = arc[i] * vScale;
      out.setRGB(1, 1, 1);
      if (o.color) {
        info.t = arc[i] / total; info.s = arc[i]; info.sx = cx; info.sy = sy0; info.x = x; info.y = y; info.z = z;
        o.color(out, info);
      }
      colr[k * 3] = out.r; colr[k * 3 + 1] = out.g; colr[k * 3 + 2] = out.b;
    }
  }
  const idx = [];
  for (let i = 0; i < N - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const A = i * (segs + 1) + j, B = (i + 1) * (segs + 1) + j, C = B + 1, D = A + 1;
      idx.push(A, C, B, A, D, C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal.array;
  for (let i = 0; i < N; i++) {
    const a = i * (segs + 1), b = a + segs;
    for (const [ia, ib] of [[a, b]]) {
      let x = nrm[ia * 3] + nrm[ib * 3], y = nrm[ia * 3 + 1] + nrm[ib * 3 + 1], z = nrm[ia * 3 + 2] + nrm[ib * 3 + 2];
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      nrm[ia * 3] = nrm[ib * 3] = x; nrm[ia * 3 + 1] = nrm[ib * 3 + 1] = y; nrm[ia * 3 + 2] = nrm[ib * 3 + 2] = z;
    }
    if (list[i].apex) {
      const t = i < N / 2 ? scl(tang[i], -1) : tang[i];
      for (let j = 0; j <= segs; j++) { const k = (a + j) * 3; nrm[k] = t[0]; nrm[k + 1] = t[1]; nrm[k + 2] = t[2]; }
    }
  }
  g.attributes.normal.needsUpdate = true;
  return g;
}

/**
 * Ellipsoid blob (eyes, nostrils, cheek bumps) with a flat colour.
 * @param {number[]} c centre
 * @param {number[]} r radii
 * @param {number|string|THREE.Color} color
 * @param {{w?: number, h?: number, thetaLength?: number}} [o]
 * @returns {THREE.BufferGeometry}
 */
export function blob(c, r, color, o = {}) {
  const g = new THREE.SphereGeometry(1, o.w ?? 12, o.h ?? 8, 0, Math.PI * 2, 0, o.thetaLength ?? Math.PI);
  g.scale(r[0], r[1], r[2]);
  g.translate(c[0], c[1], c[2]);
  return paint(g, color);
}

/** Adds a flat `color` attribute (and an `uv` if missing) to a geometry. @returns {THREE.BufferGeometry} */
export function paint(g, color) {
  const c = col(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Merges loft/blob geometries (same attributes) into one. @param {THREE.BufferGeometry[]} list @returns {THREE.BufferGeometry} */
export function merge(list) {
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  return g;
}

/** Re-centres a geometry on `pivot` and returns the pivot (the mesh position that restores the pose). */
export function pivotOn(g, pivot) {
  g.translate(-pivot[0], -pivot[1], -pivot[2]);
  return pivot;
}

/** Deterministic soft hash noise in [0, 1) for vertex colour variation. */
export function hash3(x, y, z, seed = 0) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
  return s - Math.floor(s);
}
