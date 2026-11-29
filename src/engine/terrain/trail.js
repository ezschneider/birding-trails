import * as THREE from 'three';
import { makePolyline, createPolylineIndex, smoothstep, smoothInPlace } from './polyline.js';

/**
 * @typedef {object} Trail
 * @property {THREE.CatmullRomCurve3} curve arc-length parameterised curve lying on the (smoothed) terrain
 * @property {import('./polyline.js').Polyline} polyline dense sampling of the curve (~1.5 m)
 * @property {number} length total length in metres
 * @property {number} halfWidth
 * @property {(t:number) => {position:THREE.Vector3, tangent:THREE.Vector3}} sampleTrail
 *   t in 0..1. Returns REUSED objects, copy values if you need to keep them.
 * @property {(x:number, z:number) => number} distanceToTrail metres to the centreline (Infinity if beyond range)
 * @property {(x:number, z:number) => {distance:number, t:number, y:number}} projectToTrail
 *   nearest trail point info. Returns a REUSED object.
 * @property {(x:number, z:number, h:number) => number} trailHeightBlend returns `h` flattened toward the trail height
 */

/**
 * Builds a trail from XZ control points, lying on the terrain.
 * @param {[number, number][]} controlPoints
 * @param {(x:number, z:number) => number} rawHeightAt raw (uncarved) terrain height
 * @param {{width?: number, falloff?: number, depth?: number, spacing?: number, smooth?: number}} [opts]
 *   width: flat corridor width (m, default 2.2); falloff: blend distance outside it (default 3);
 *   depth: groove depth at the centre (default 0.05); spacing: sample spacing (default 1.5);
 *   smooth: height smoothing radius in samples (default 8)
 * @returns {Trail}
 */
export function createTrail(controlPoints, rawHeightAt, opts = {}) {
  const halfWidth = (opts.width ?? 2.2) / 2;
  const falloff = opts.falloff ?? 3;
  const depth = opts.depth ?? 0.05;
  const spacing = opts.spacing ?? 1.5;

  const flat = new THREE.CatmullRomCurve3(
    controlPoints.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  flat.arcLengthDivisions = 2000;
  const n = Math.max(2, Math.ceil(flat.getLength() / spacing));
  const dense = flat.getSpacedPoints(n);
  const ys = new Float32Array(dense.length);
  for (let i = 0; i < dense.length; i++) ys[i] = rawHeightAt(dense[i].x, dense[i].z);
  smoothInPlace(ys, dense.length, opts.smooth ?? 8);
  for (let i = 0; i < dense.length; i++) dense[i].y = ys[i];

  const polyline = makePolyline(dense);
  const curvePts = dense.filter((_, i) => i % 3 === 0 || i === dense.length - 1);
  const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal');
  curve.arcLengthDivisions = 1000;

  const index = createPolylineIndex(polyline, halfWidth + falloff);
  const scratch = { position: new THREE.Vector3(), tangent: new THREE.Vector3() };
  const proj = { distance: 0, t: 0, y: 0 };

  return {
    curve, polyline, length: polyline.length, halfWidth,
    sampleTrail(t) {
      const u = t < 0 ? 0 : t > 1 ? 1 : t;
      curve.getPointAt(u, scratch.position);
      curve.getTangentAt(u, scratch.tangent);
      return scratch;
    },
    distanceToTrail(x, z) {
      return index.query(x, z);
    },
    projectToTrail(x, z) {
      proj.distance = index.query(x, z); proj.t = index.u; proj.y = index.y;
      return proj;
    },
    trailHeightBlend(x, z, h) {
      const d = index.query(x, z);
      if (d === Infinity) return h;
      const w = 1 - smoothstep(halfWidth, halfWidth + falloff, d);
      const target = index.y - depth * (1 - smoothstep(0, halfWidth, d));
      return h + (target - h) * w;
    },
  };
}
