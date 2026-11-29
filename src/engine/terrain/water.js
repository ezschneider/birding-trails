import * as THREE from 'three';
import { makePolyline, createPolylineIndex, smoothstep, smoothInPlace } from './polyline.js';

/**
 * @typedef {object} WaterBody
 * @property {'stream'|'lagoon'} kind
 * @property {THREE.Mesh} mesh
 * @property {number} width stream width (lagoon: smaller diameter)
 * @property {import('./polyline.js').Polyline|null} polyline stream centreline with surface heights (null for lagoon)
 * @property {(x:number, z:number) => number} streamDistance metres to the centreline (stream) or
 *   to the shore, negative inside (lagoon). Infinity when far.
 * @property {(x:number, z:number) => number} levelAt water surface height near x,z (valid when close)
 * @property {(x:number, z:number, h:number) => number} carve returns terrain height `h` with the bed carved in
 * @property {(x:number, z:number) => number} bankFactor 0..1: 1 in the channel bed, fading to 0 about
 *   1.5 m beyond the bank crest. Use it to colour damp/dark banks.
 * @property {(time:number) => void} update advance the flow animation (seconds)
 */

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uHighlight;
uniform float uOpacity;
uniform float uFlow;
varying vec2 vUv;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  vec2 p = vec2(vUv.x * 6.0, vUv.y * 1.5 - uTime * uFlow);
  float r = sin(p.y * 6.0 + sin(p.x * 3.0 + uTime) * 1.5)
          * sin(p.y * 3.7 - p.x * 2.0 + uTime * 0.6);
  float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  vec3 col = mix(uColor, uHighlight, smoothstep(0.35, 0.95, r) * 0.55);
  gl_FragColor = vec4(col, uOpacity * mix(0.55, 1.0, edge));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Creates the shared flowing-water material. The atmosphere agent can replace the shaders.
 * @param {{color?: number, highlight?: number, opacity?: number, flow?: number}} [o]
 * @returns {THREE.ShaderMaterial} material; advance `material.uniforms.uTime.value`
 */
export function createWaterMaterial(o = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(o.color ?? 0x3b6b63) },
      uHighlight: { value: new THREE.Color(o.highlight ?? 0xcfe6df) },
      uOpacity: { value: o.opacity ?? 0.85 },
      uFlow: { value: o.flow ?? 1.2 },
    }]),
  });
}

/**
 * Creates a stream/river from XZ control points. Surface height follows the smoothed terrain and
 * never rises downstream (points are ordered upstream to downstream).
 * @param {{
 *  points: [number, number][], width?: number, rawHeightAt: (x:number, z:number) => number,
 *  depth?: number, bank?: number, spacing?: number, drop?: number, material?: THREE.ShaderMaterial
 * }} o width default 3 m; depth: bed below surface (0.5); bank: carve falloff beyond the edge (3);
 *   drop: how far the surface sits under the smoothed terrain (0.15)
 * @returns {WaterBody}
 */
export function createStream(o) {
  const width = o.width ?? 3;
  const half = width / 2;
  const depth = o.depth ?? 0.5;
  const bank = o.bank ?? 0.9;
  const bankH = o.bankHeight ?? 0.95;
  const meshHalf = half * 1.18; // ribbon edge hides under the banks; the shader fades alpha out before the shoreline
  const blend = 3;
  const reach = half + bank + blend;
  const spacing = o.spacing ?? 2;
  const curve = new THREE.CatmullRomCurve3(o.points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  curve.arcLengthDivisions = 1000;
  const pts = curve.getSpacedPoints(Math.max(2, Math.ceil(curve.getLength() / spacing)));
  const ys = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i++) ys[i] = o.rawHeightAt(pts[i].x, pts[i].z);
  smoothInPlace(ys, pts.length, 12);
  for (let i = 0; i < pts.length; i++) {
    ys[i] -= o.drop ?? 0.3;
    if (i > 0 && ys[i] > ys[i - 1] - 0.003) ys[i] = ys[i - 1] - 0.003; // strictly downhill
    pts[i].y = ys[i];
  }
  const polyline = makePolyline(pts);
  const index = createPolylineIndex(polyline, 40);

  // Ribbon geometry.
  const n = pts.length;
  const pos = new Float32Array(n * 2 * 3), uv = new Float32Array(n * 2 * 2);
  const idx = new Uint32Array((n - 1) * 6);
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    if (i > 0) run += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const k = i * 2;
    pos.set([pts[i].x + tz * meshHalf, pts[i].y, pts[i].z - tx * meshHalf], k * 3);
    pos.set([pts[i].x - tz * meshHalf, pts[i].y, pts[i].z + tx * meshHalf], (k + 1) * 3);
    uv.set([0, run / width, 1, run / width], k * 2);
    if (i < n - 1) idx.set([k, k + 1, k + 2, k + 1, k + 3, k + 2], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const material = o.material ?? createWaterMaterial();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'stream';
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;

  return {
    kind: 'stream', mesh, width, polyline,
    streamDistance(x, z) { return index.query(x, z); },
    levelAt(x, z) { index.query(x, z); return index.y; },
    carve(x, z, h) {
      const d = index.query(x, z);
      if (d > reach) return h;
      const level = index.y;
      if (d <= half) { const s = d / half; return level - depth + (depth + 0.22) * s * s * s; } // waterline near 0.9 x half
      const top = Math.max(h, level + bankH);
      if (d <= half + bank) { const e = level + 0.22; return e + (top - e) * smoothstep(half, half + bank, d); }
      return top + (h - top) * smoothstep(half + bank, reach, d);
    },
    bankFactor(x, z) {
      const d = index.query(x, z);
      if (d > half + bank + 1.5) return 0;
      return d <= half + 0.3 ? 1 : 1 - smoothstep(half + 0.3, half + bank + 1.5, d);
    },
    update(time) { material.uniforms.uTime.value = time; },
  };
}

/**
 * Creates an elliptical lagoon (flat water plane).
 * @param {{
 *  center: [number, number], radiusX: number, radiusZ?: number, rotation?: number, level: number,
 *  depth?: number, bank?: number, segments?: number, material?: THREE.ShaderMaterial
 * }} o rotation in radians around Y; level: surface height; depth: bed below surface (1.2); bank: carve falloff (4)
 * @returns {WaterBody}
 */
export function createLagoon(o) {
  const rx = o.radiusX, rz = o.radiusZ ?? o.radiusX;
  const depth = o.depth ?? 1.2, bank = o.bank ?? 4;
  const seg = o.segments ?? 48;
  const [cx, cz] = o.center;
  const cos = Math.cos(o.rotation ?? 0), sin = Math.sin(o.rotation ?? 0);
  const pos = new Float32Array((seg + 1) * 3), uv = new Float32Array((seg + 1) * 2);
  const idx = new Uint16Array(seg * 3);
  pos.set([cx, o.level, cz], 0); uv.set([0.5, 0.5], 0);
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const lx = Math.cos(a) * rx, lz = Math.sin(a) * rz;
    pos.set([cx + lx * cos + lz * sin, o.level, cz - lx * sin + lz * cos], (i + 1) * 3);
    uv.set([(i % 2), 0.5 + (i * 0.5)], (i + 1) * 2);
    idx.set([0, 1 + ((i + 1) % seg), 1 + i], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const material = o.material ?? createWaterMaterial({ flow: 0.15 });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'lagoon';
  mesh.renderOrder = 1;
  const shoreDist = (x, z) => {
    const dx = x - cx, dz = z - cz;
    const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
    return (Math.hypot(lx / rx, lz / rz) - 1) * Math.min(rx, rz);
  };
  return {
    kind: 'lagoon', mesh, width: Math.min(rx, rz) * 2, polyline: null,
    streamDistance: shoreDist,
    levelAt() { return o.level; },
    bankFactor(x, z) { const d = shoreDist(x, z); return d > bank ? 0 : 1 - smoothstep(0, bank, d); },
    carve(x, z, h) {
      const d = shoreDist(x, z);
      if (d > bank) return h;
      const w = 1 - smoothstep(-2, bank, d);
      return h + (o.level - depth - h) * w;
    },
    update(time) { material.uniforms.uTime.value = time; },
  };
}

/**
 * @typedef {object} Water
 * @property {WaterBody[]} bodies
 * @property {THREE.Mesh[]} meshes
 * @property {(x:number, z:number) => number} streamDistance minimum over all bodies (Infinity when far)
 * @property {(x:number, z:number, h:number) => number} carve applies every body's bed carving
 * @property {(x:number, z:number) => number} bankFactor max over bodies, 0..1
 * @property {(time:number) => void} update
 */

/**
 * Groups water bodies into the `water` object returned by `buildTerrain`.
 * @param {WaterBody[]} bodies
 * @returns {Water}
 */
export function createWater(bodies) {
  return {
    bodies,
    meshes: bodies.map((b) => b.mesh),
    streamDistance(x, z) {
      let m = Infinity;
      for (let i = 0; i < bodies.length; i++) m = Math.min(m, bodies[i].streamDistance(x, z));
      return m;
    },
    bankFactor(x, z) {
      let m = 0;
      for (let i = 0; i < bodies.length; i++) m = Math.max(m, bodies[i].bankFactor(x, z));
      return m;
    },
    carve(x, z, h) {
      for (let i = 0; i < bodies.length; i++) h = bodies[i].carve(x, z, h);
      return h;
    },
    update(time) { for (let i = 0; i < bodies.length; i++) bodies[i].update(time); },
  };
}
