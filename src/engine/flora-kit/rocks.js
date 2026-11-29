import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeNoise2D } from '../util/noise.js';
import { toRng, toColor } from './builder.js';

/**
 * @typedef {object} RockParams
 * @property {number} [radius=0.5] mean radius (m)
 * @property {number} [detail=1] icosphere subdivision (1 = 80 faces, 2 = 320)
 * @property {number} [roughness=0.28] displacement amplitude as a fraction of the radius
 * @property {number} [flatten=0.65] vertical scale (1 = round boulder)
 * @property {import('./builder.js').ColorLike} [color=0x7a7872] base stone colour
 * @property {import('./builder.js').ColorLike} [mossColor=0x4a6b2c]
 * @property {number} [mossAmount=0.5] 0..1: how far moss creeps down from the up-facing surfaces
 */

/**
 * Noisy icosphere boulder, sitting on y=0. Vertex colours blend stone to moss by the
 * surface normal's Y (moss on top), so a standard vertexColors material shows moss for free;
 * set mossAmount 0 for bare rock. aWindWeight is 0 (static).
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {RockParams} [p]
 * @returns {THREE.BufferGeometry}
 */
export function createRock(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const R = p.radius ?? 0.5, rough = p.roughness ?? 0.28, flat = p.flatten ?? 0.65;
  const noise = makeNoise2D(Math.floor(rng() * 1e9));
  const ox = rng() * 50, oy = rng() * 50;
  const sx = range01(rng, 0.85, 1.2), sz = range01(rng, 0.85, 1.2);
  let g = new THREE.IcosahedronGeometry(1, p.detail ?? 1);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const f = 1.6;
    const n = noise(v.x * f + v.z * 7.3 + ox, v.y * f - v.z * 3.1 + oy) * 0.65
      + noise(v.x * f * 2.3 + v.y * 5.1 + oy, v.z * f * 2.3 - v.x * 2.7 + ox) * 0.35;
    const r = R * (1 + rough * n);
    pos.setXYZ(i, v.x * r * sx, v.y * r * flat, v.z * r * sz);
  }
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox.min.y * 0.9, 0); // sink slightly into the ground
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  const col = new Float32Array(pos.count * 3), uv = new Float32Array(pos.count * 2);
  const stone = toColor(p.color ?? 0x7a7872), moss = toColor(p.mossColor ?? 0x4a6b2c), c = new THREE.Color();
  const mossAmount = p.mossAmount ?? 0.5;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const shade = 0.85 + 0.3 * (noise(v.x * 4 + ox, v.z * 4 + oy) * 0.5 + 0.5);
    c.copy(stone).multiplyScalar(shade);
    const m = THREE.MathUtils.smoothstep(nrm.getY(i) + mossAmount * 0.9 - 0.45, 0.0, 0.5);
    if (mossAmount > 0) c.lerp(moss, m * Math.min(1, mossAmount * 1.4));
    col.set([c.r, c.g, c.b], i * 3);
    uv[i * 2] = Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5;
    uv[i * 2 + 1] = v.y / (R * 2) + 0.5;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aWindWeight', new THREE.BufferAttribute(new Float32Array(pos.count), 1));
  g.computeBoundingSphere();
  return g;
}

const range01 = (rng, a, b) => a + (b - a) * rng();
