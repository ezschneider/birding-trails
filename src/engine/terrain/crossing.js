import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/rng.js';

/**
 * @typedef {{x:number, z:number, dirX:number, dirZ:number, sin:number, trailY:number, waterY:number}} Crossing
 * @typedef {{x:number, z:number, dx:number, dz:number, halfLength:number, halfWidth:number, y:number}} Deck
 *   walkable rectangle: centre, unit direction along the trail, half extents, top height
 */

/**
 * Finds where a trail polyline crosses a stream polyline (XZ plane).
 * @param {{polyline: import('./polyline.js').Polyline}} trail
 * @param {{polyline: import('./polyline.js').Polyline}} stream
 * @returns {Crossing[]} ordered along the trail
 */
export function findCrossings(trail, stream) {
  const a = trail.polyline, b = stream.polyline;
  /** @type {Crossing[]} */
  const out = [];
  for (let i = 0; i < a.count - 1; i++) {
    const ax = a.x[i], az = a.z[i], rx = a.x[i + 1] - ax, rz = a.z[i + 1] - az;
    for (let j = 0; j < b.count - 1; j++) {
      const bx = b.x[j], bz = b.z[j], sx = b.x[j + 1] - bx, sz = b.z[j + 1] - bz;
      const den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((bx - ax) * sz - (bz - az) * sx) / den;
      const u = ((bx - ax) * rz - (bz - az) * rx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const x = ax + rx * t, z = az + rz * t;
      if (out.some((c) => Math.hypot(c.x - x, c.z - z) < 6)) continue;
      const l = Math.hypot(rx, rz) || 1;
      out.push({
        x, z, dirX: rx / l, dirZ: rz / l, sin: Math.min(1, Math.abs(den) / (l * (Math.hypot(sx, sz) || 1))),
        trailY: a.y[i] + (a.y[i + 1] - a.y[i]) * t,
        waterY: b.y[j] + (b.y[j + 1] - b.y[j]) * u,
      });
    }
  }
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

/**
 * Box placed with a local centre, optional Y rotation and a vertex colour.
 * @returns {THREE.BufferGeometry}
 */
function box(w, h, d, x, y, z, color, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  _q.setFromEuler(_e.set(0, rotY, 0));
  g.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _s));
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Builds a wooden bridge (planks, two stringers, two rails with posts) merged into ONE mesh.
 * The deck top is level, at least 0.35 m above the water, and extends 2 m past each bank.
 * @param {Crossing} crossing
 * @param {{streamWidth: number, trailWidth?: number, seed?: number, bedDepth?: number}} o
 *   bedDepth: stream bed below the surface, for the abutment posts (default 0.55)
 * @returns {{mesh: THREE.Mesh, position: THREE.Vector3, deck: Deck}}
 */
export function createBridge(crossing, o) {
  const rng = mulberry32(o.seed ?? 7);
  const width = Math.max(1.4, o.trailWidth ?? 1.6);
  const span = Math.max(0.55, crossing.sin ?? 1); // oblique crossings need a longer deck
  const length = o.streamWidth / span + 4;
  const deckY = Math.max(crossing.trailY, crossing.waterY + 0.5);
  const half = o.streamWidth / 2 / span;
  const bedDrop = deckY - (crossing.waterY - (o.bedDepth ?? 0.5)); // deck top to stream bed
  const color = new THREE.Color();
  const wood = (l) => color.setHSL(0.08 + rng() * 0.02, 0.3, l + rng() * 0.05).clone();
  const parts = [];
  const plankW = 0.22, gap = 0.04;
  const nPlanks = Math.floor(length / (plankW + gap));
  for (let i = 0; i < nPlanks; i++) {
    const x = -length / 2 + plankW / 2 + i * (plankW + gap);
    parts.push(box(plankW, 0.06, width, x, -0.03, 0, wood(0.3), (rng() - 0.5) * 0.03));
  }
  // Abutments: a sill log across the width on each bank plus posts down into the channel edge.
  for (const e of [-1, 1]) {
    const ax = e * (half + 0.35);
    parts.push(box(0.4, 0.4, width + 0.2, ax, -0.35, 0, wood(0.18)));
    for (const s of [-1, 1]) parts.push(box(0.22, bedDrop + 0.2, 0.22, ax, -0.21 - bedDrop / 2 + 0.1, s * (width / 2 - 0.1), wood(0.16)));
  }
  for (const s of [-1, 1]) {
    parts.push(box(length, 0.14, 0.12, 0, -0.14, s * (width / 2 - 0.1), wood(0.2)));
    parts.push(box(length, 0.07, 0.07, 0, 0.95, s * (width / 2), wood(0.26)));
    parts.push(box(length, 0.05, 0.05, 0, 0.5, s * (width / 2), wood(0.24)));
    const nPosts = Math.max(2, Math.round(length / 1.5) + 1);
    for (let i = 0; i < nPosts; i++) {
      const x = -length / 2 + 0.1 + (i / (nPosts - 1)) * (length - 0.2);
      parts.push(box(0.09, 1.0, 0.09, x, 0.45, s * (width / 2), wood(0.22)));
    }
  }
  const geo = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'bridge';
  mesh.position.set(crossing.x, deckY, crossing.z);
  mesh.rotation.y = -Math.atan2(crossing.dirZ, crossing.dirX);
  return {
    mesh,
    position: mesh.position,
    deck: { x: crossing.x, z: crossing.z, dx: crossing.dirX, dz: crossing.dirZ, halfLength: length / 2, halfWidth: width / 2, y: deckY },
  };
}

/**
 * Builds stepping stones across the stream as one InstancedMesh.
 * @param {Crossing} crossing
 * @param {{streamWidth: number, seed?: number}} o
 * @returns {{mesh: THREE.InstancedMesh, position: THREE.Vector3, deck: null}}
 */
export function createStones(crossing, o) {
  const rng = mulberry32(o.seed ?? 11);
  const count = Math.max(3, Math.ceil((o.streamWidth + 1.5) / 0.85));
  const geo = new THREE.IcosahedronGeometry(0.4, 1);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x77786f, flatShading: true }), count);
  mesh.name = 'stepping-stones';
  const span = o.streamWidth + 1.5;
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1) - 0.5;
    const jitter = (rng() - 0.5) * 0.25;
    const sy = 0.35 + rng() * 0.1;
    _q.setFromEuler(_e.set(0, rng() * 6.28, 0));
    _p.set(crossing.x + crossing.dirX * f * span - crossing.dirZ * jitter,
      crossing.waterY + 0.12 - 0.4 * sy,
      crossing.z + crossing.dirZ * f * span + crossing.dirX * jitter);
    _s.set(1 + rng() * 0.3, sy, 1 + rng() * 0.3);
    mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
  }
  _s.set(1, 1, 1);
  mesh.instanceMatrix.needsUpdate = true;
  return { mesh, position: new THREE.Vector3(crossing.x, crossing.waterY, crossing.z), deck: null };
}

/**
 * Builds a crossing where the trail meets a stream.
 * @param {{polyline: object, halfWidth?: number, width?: number}} trail
 * @param {{polyline: object, width: number}} stream a stream WaterBody
 * @param {{type?: 'bridge'|'stones', index?: number}} [o] index: which crossing along the trail (default 0)
 * @returns {{mesh: THREE.Object3D, position: THREE.Vector3, deck: Deck|null, crossings: number}|null}
 *   null when they do not intersect. Pass `deck` to makeHeightSampler so players can walk over the bridge.
 */
export function buildCrossing(trail, stream, o = {}) {
  const found = findCrossings(trail, stream);
  const c = found[o.index ?? 0];
  if (!c) return null;
  const built = o.type === 'stones'
    ? createStones(c, { streamWidth: stream.width })
    : createBridge(c, { streamWidth: stream.width, trailWidth: (trail.halfWidth ?? 0.8) * 2 });
  return { ...built, crossings: found.length };
}
