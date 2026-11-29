import * as THREE from 'three';

/**
 * @typedef {{minX:number, maxX:number, minZ:number, maxZ:number}} Bounds
 */

/**
 * Builds a vertex-colored heightfield mesh.
 * @param {(x:number, z:number) => number} heightAt
 * @param {Bounds} bounds
 * @param {{segments?: number, colorAt?: (x:number, z:number, h:number, out:THREE.Color) => void}} [opts]
 * @returns {THREE.Mesh}
 */
export function buildTerrainMesh(heightAt, bounds, opts = {}) {
  const segments = opts.segments ?? 200;
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxZ - bounds.minZ;
  const n = segments + 1;
  const pos = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const c = new THREE.Color();
  const defaultColor = (x, z, h, out) => out.setHSL(0.27, 0.35, 0.18 + Math.min(0.12, Math.max(0, h * 0.01)));
  const colorAt = opts.colorAt ?? defaultColor;
  let k = 0;
  for (let j = 0; j < n; j++) {
    const z = bounds.minZ + (j / segments) * d;
    for (let i = 0; i < n; i++) {
      const x = bounds.minX + (i / segments) * w;
      const h = heightAt(x, z);
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
      colorAt(x, z, h, c);
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
      k += 3;
    }
  }
  const idx = new Uint32Array(segments * segments * 6);
  let m = 0;
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * n + i, b = a + 1, cc = a + n, dd = cc + 1;
      idx[m++] = a; idx[m++] = cc; idx[m++] = b;
      idx[m++] = b; idx[m++] = cc; idx[m++] = dd;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'terrain';
  return mesh;
}
