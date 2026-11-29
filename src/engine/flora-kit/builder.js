import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';

/**
 * Shared geometry plumbing for the flora generators.
 *
 * Every generator returns an indexed THREE.BufferGeometry with attributes:
 *  - `position`, `normal`, `uv`
 *  - `color` (vertex colours, linear RGB)
 *  - `aWindWeight` (float, 0 = rigid base/trunk, 1 = free tip). Wind shaders may
 *    multiply their displacement by it. Generators never depend on any wind code.
 *
 * Local conventions: +Y is up; leaves/fronds extend along +X, widths along Z.
 */

/** @typedef {number|(() => number)} RngLike a numeric seed or a function returning floats in [0,1) */
/** @typedef {number|string|THREE.Color} ColorLike */

/**
 * @param {RngLike|undefined} r
 * @returns {() => number}
 */
export function toRng(r) {
  return typeof r === 'function' ? r : mulberry32(r === undefined ? 1 : r);
}

const _c = new THREE.Color();

/**
 * @param {ColorLike} c
 * @returns {THREE.Color} a new colour
 */
export function toColor(c) { return new THREE.Color(c); }

/** Uniform float in [a, b]. */
export const range = (rng, a, b) => a + (b - a) * rng();

/**
 * Accumulates vertices/triangles with an optional current transform.
 * Build-time only (allocates); never use in the render loop.
 */
export class MeshBuilder {
  constructor() {
    /** @type {number[]} */ this.pos = [];
    /** @type {number[]} */ this.col = [];
    /** @type {number[]} */ this.uv = [];
    /** @type {number[]} */ this.wind = [];
    /** @type {number[]} */ this.idx = [];
    /** @type {boolean[]} per triangle: thin double-sided card */ this.card = [];
    /** @type {boolean} while true, new triangles are flagged as double-sided cards */ this.cardMode = false;
    /** @type {number[]} per-vertex normal overrides, 3 floats per vertex (NaN = computed) */ this.nrm = [];
    /** @type {{u0:number,v0:number,u1:number,v1:number}|null} when set, `vert` maps (u,v) in 0..1 into this
     *  atlas rect (so bark/rachis tubes sample the opaque 'solid' tile of an atlas material) */
    this.uvRemap = null;
    /** @type {THREE.Matrix4} */ this.matrix = new THREE.Matrix4();
    this._v = new THREE.Vector3();
  }

  /** Number of vertices so far. */
  get count() { return this.pos.length / 3; }

  /**
   * Adds a vertex (position transformed by `this.matrix`).
   * @param {boolean} [rawUV=false] true = `u,v` are final atlas UVs (skip `uvRemap`)
   * @returns {number} vertex index
   */
  vert(x, y, z, color, u, v, wind, rawUV = false) {
    const p = this._v.set(x, y, z).applyMatrix4(this.matrix);
    this.pos.push(p.x, p.y, p.z);
    this.col.push(color.r, color.g, color.b);
    const r = rawUV ? null : this.uvRemap;
    if (r) this.uv.push(r.u0 + (r.u1 - r.u0) * u, r.v0 + (r.v1 - r.v0) * v);
    else this.uv.push(u, v);
    this.wind.push(wind);
    this.nrm.push(NaN, NaN, NaN);
    return this.pos.length / 3 - 1;
  }

  /** Overrides the normal of vertex `i` (world/builder space, normalised by the caller). */
  setNormal(i, x, y, z) { this.nrm[i * 3] = x; this.nrm[i * 3 + 1] = y; this.nrm[i * 3 + 2] = z; }

  /** Adds a CCW triangle (flagged as a card while `cardMode` is on). */
  tri(a, b, c) { this.idx.push(a, b, c); this.card.push(this.cardMode); }

  /** Adds a CCW quad (a,b,c,d around). */
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  /**
   * Runs `fn` with `matrix` composed onto the current transform, then restores it.
   * @param {THREE.Matrix4} matrix
   * @param {() => void} fn
   */
  withMatrix(matrix, fn) {
    const prev = this.matrix.clone();
    this.matrix.multiply(matrix);
    fn();
    this.matrix.copy(prev);
  }

  /**
   * @param {{mirrorCards?: boolean}} [o] mirrorCards (default true): triangles added while
   *   `cardMode` was on (leaves, fins) get a flipped-winding copy on duplicated vertices, so thin
   *   cards are lit correctly from both sides with the default FrontSide material.
   *   Solid parts (tubes) are never duplicated.
   * @param {{color: ColorLike, amount?: number}} [o.backTint] colour the mirrored back faces are blended
   *   toward (e.g. silvery leaf undersides); amount 0..1 (default 0.7)
   * @returns {THREE.BufferGeometry}
   */
  build(o = {}) {
    const backTint = o.backTint ? { color: toColor(o.backTint.color), amount: o.backTint.amount ?? 0.7 } : null;
    const pos = this.pos.slice(), col = this.col.slice(), uv = this.uv.slice(), wind = this.wind.slice();
    const idx = this.idx.slice();
    const nrm = this.nrm.slice();
    if (o.mirrorCards !== false) {
      const map = new Map();
      const dup = (i) => {
        let k = map.get(i);
        if (k === undefined) {
          k = pos.length / 3;
          pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
          if (backTint) {
            const k = backTint.amount;
            col.push(col[i * 3] + (backTint.color.r - col[i * 3]) * k,
              col[i * 3 + 1] + (backTint.color.g - col[i * 3 + 1]) * k,
              col[i * 3 + 2] + (backTint.color.b - col[i * 3 + 2]) * k);
          } else col.push(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
          uv.push(uv[i * 2], uv[i * 2 + 1]);
          wind.push(wind[i]);
          nrm.push(NaN, NaN, NaN);
          map.set(i, k);
        }
        return k;
      };
      for (let t = 0; t < this.card.length; t++) {
        if (this.card[t]) idx.push(dup(this.idx[t * 3]), dup(this.idx[t * 3 + 2]), dup(this.idx[t * 3 + 1]));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aWindWeight', new THREE.Float32BufferAttribute(wind, 1));
    const big = pos.length / 3 > 65535;
    g.setIndex(big ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const na = g.getAttribute('normal');
    for (let i = 0; i < nrm.length / 3; i++) {
      if (nrm[i * 3] === nrm[i * 3]) na.setXYZ(i, nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/**
 * Transform helper: translate, then yaw (about Y), pitch (about Z, lifts local +X
 * toward +Y), roll (about X) and uniform scale.
 * @returns {THREE.Matrix4}
 */
export function frame(x, y, z, yaw = 0, pitch = 0, roll = 0, s = 1) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(roll, yaw, pitch, 'YZX'));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
}

/**
 * Arc in the local XY plane starting at the origin heading along +X rotated up by
 * `pitch`, bending downward by `bend` radians in total.
 * @returns {{x:number[], y:number[], angle:number[]}} `steps+1` samples; angle = tangent pitch
 */
export function arcPath(length, pitch, bend, steps) {
  const x = [0], y = [0], angle = [pitch];
  const ds = length / steps;
  for (let i = 1; i <= steps; i++) {
    const a = pitch - bend * ((i - 0.5) / steps) ** 1.5;
    x.push(x[i - 1] + Math.cos(a) * ds);
    y.push(y[i - 1] + Math.sin(a) * ds);
    angle.push(pitch - bend * (i / steps) ** 1.5);
  }
  return { x, y, angle };
}

/**
 * Adds a tapered tube along a polyline using parallel-transport frames.
 * @param {MeshBuilder} b
 * @param {{x:number,y:number,z:number}[]} pts
 * @param {number[]} radii one radius per point
 * @param {object} [o]
 * @param {number} [o.sides=5]
 * @param {ColorLike} [o.color0] colour at the start
 * @param {ColorLike} [o.color1] colour at the end
 * @param {(p:{x:number,y:number,z:number}, t:number)=>number} [o.windFn] weight per ring (default t)
 * @param {boolean} [o.capEnd=true] close the end with a point
 */
export function addTube(b, pts, radii, o = {}) {
  const sides = o.sides || 5;
  const c0 = toColor(o.color0 ?? 0x5a4630), c1 = toColor(o.color1 ?? o.color0 ?? 0x5a4630);
  const wf = o.windFn || ((p, t) => t);
  const n = pts.length;
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  const prevT = new THREE.Vector3(), axis = new THREE.Vector3();
  const rings = [];
  const cum = [0];
  let total = 0;
  for (let i = 1; i < n; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
    cum.push(total);
  }
  total = total || 1;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(n - 1, i + 1)];
    T.set(c.x - a.x, c.y - a.y, c.z - a.z).normalize();
    if (i === 0) {
      const up = Math.abs(T.y) < 0.9;
      N.set(up ? 0 : 1, up ? 1 : 0, 0).cross(T).normalize();
    } else {
      axis.crossVectors(prevT, T);
      const l = axis.length();
      if (l > 1e-6) N.applyAxisAngle(axis.divideScalar(l), Math.acos(THREE.MathUtils.clamp(prevT.dot(T), -1, 1)));
    }
    prevT.copy(T);
    B.crossVectors(T, N).normalize();
    const t = cum[i] / total;
    const col = _c.copy(c0).lerp(c1, t);
    const w = wf(pts[i], t);
    const ring = [];
    for (let s = 0; s <= sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      const cx = Math.cos(ang), sy = Math.sin(ang);
      ring.push(b.vert(
        pts[i].x + (N.x * cx + B.x * sy) * radii[i],
        pts[i].y + (N.y * cx + B.y * sy) * radii[i],
        pts[i].z + (N.z * cx + B.z * sy) * radii[i],
        col, s / sides, t, w));
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let s = 0; s < sides; s++) b.quad(rings[i][s], rings[i][s + 1], rings[i + 1][s + 1], rings[i + 1][s]);
  }
  if (o.capEnd !== false) {
    const e = pts[n - 1];
    const r = radii[n - 1];
    const tip = b.vert(e.x + T.x * r, e.y + T.y * r, e.z + T.z * r, _c.copy(c1), 0.5, 1, wf(e, 1));
    for (let s = 0; s < sides; s++) b.tri(rings[n - 1][s], rings[n - 1][s + 1], tip);
  }
}
