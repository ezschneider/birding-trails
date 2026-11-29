import * as THREE from 'three';
import { smoothstep } from './polyline.js';
import { buildAdaptiveGeometry, ADAPTIVE_RESOLUTION } from './adaptive.js';

/**
 * @typedef {{minX:number, maxX:number, minZ:number, maxZ:number}} Bounds
 * @typedef {(x:number, z:number, h:number, slope:number, out:THREE.Color) => void} ColorAt
 *   slope is rise/run (0 = flat, 1 = 45 degrees)
 */

/** Grid segments per side by quality level. */
export const TERRAIN_SEGMENTS = { high: 640, medium: 448, low: 288 };

/**
 * Detail focus list for the adaptive terrain, derived from a `buildTerrain()` result: the trail (full detail within
 * 25 m), the water bodies (within 6 m) and anything the trail lists in `terrain.lodFocus` (`TerrainFocus[]`).
 * @param {{trail?: {polyline: object}, water?: {streamDistance: Function}, lodFocus?: object[]}} terrain
 * @returns {import('./adaptive.js').TerrainFocus[]}
 */
export function terrainFocus(terrain) {
  const f = [];
  if (terrain.trail?.polyline) f.push({ polyline: terrain.trail.polyline, radius: 25 });
  if (terrain.water?.streamDistance) f.push({ distance: terrain.water.streamDistance, radius: 6 });
  if (terrain.lodFocus) f.push(...terrain.lodFocus);
  return f;
}

/**
 * Builds a vertex-coloured heightfield mesh with analytic-style normals (central differences).
 * With `opts.focus` (see {@link terrainFocus}) the mesh is adaptive: ~0.5 m spacing near the focus features, down to
 * 8 m far away, crack-free (see adaptive.js). Without it, a uniform grid is used.
 * @param {(x:number, z:number) => number} heightAt
 * @param {Bounds} bounds
 * @param {{quality?: 'high'|'medium'|'low', segments?: number, colorAt?: ColorAt,
 *   focus?: import('./adaptive.js').TerrainFocus[]}} [opts]
 *   segments overrides the quality-derived resolution (and forces the uniform grid)
 * @returns {THREE.Mesh} `mesh.userData.triangles` holds the triangle count
 */
export function buildTerrainMesh(heightAt, bounds, opts = {}) {
  if (opts.focus?.length && !opts.segments) return buildAdaptiveMesh(heightAt, bounds, opts);
  const segments = opts.segments ?? TERRAIN_SEGMENTS[opts.quality ?? 'high'] ?? 240;
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxZ - bounds.minZ;
  const stepX = w / segments, stepZ = d / segments;
  const n = segments + 1;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const z = bounds.minZ + j * stepZ;
    for (let i = 0; i < n; i++) heights[j * n + i] = heightAt(bounds.minX + i * stepX, z);
  }
  const defaultColor = (x, z, h, slope, out) => {
    out.setHSL(0.27, 0.35, 0.18 + 0.06 * smoothstep(0, 12, h));
    out.lerp(_rock, smoothstep(0.5, 1, slope));
  };
  const colorAt = opts.colorAt ?? defaultColor;
  const pos = new Float32Array(n * n * 3);
  const nor = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  const c = new THREE.Color();
  let k = 0;
  for (let j = 0; j < n; j++) {
    const z = bounds.minZ + j * stepZ;
    for (let i = 0; i < n; i++) {
      const x = bounds.minX + i * stepX;
      const hL = heights[j * n + Math.max(0, i - 1)], hR = heights[j * n + Math.min(segments, i + 1)];
      const hD = heights[Math.max(0, j - 1) * n + i], hU = heights[Math.min(segments, j + 1) * n + i];
      const dhx = (hR - hL) / ((Math.min(segments, i + 1) - Math.max(0, i - 1)) * stepX);
      const dhz = (hU - hD) / ((Math.min(segments, j + 1) - Math.max(0, j - 1)) * stepZ);
      const il = 1 / Math.sqrt(dhx * dhx + 1 + dhz * dhz);
      const h = heights[j * n + i];
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
      nor[k] = -dhx * il; nor[k + 1] = il; nor[k + 2] = -dhz * il;
      colorAt(x, z, h, Math.sqrt(dhx * dhx + dhz * dhz), c);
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
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'terrain';
  mesh.userData.triangles = segments * segments * 2;
  return mesh;
}

function buildAdaptiveMesh(heightAt, bounds, opts) {
  const defaultColor = (x, z, h, slope, out) => {
    out.setHSL(0.27, 0.35, 0.18 + 0.06 * smoothstep(0, 12, h));
    out.lerp(_rock, smoothstep(0.5, 1, slope));
  };
  const geo = buildAdaptiveGeometry(heightAt, bounds, {
    focus: opts.focus,
    resolution: ADAPTIVE_RESOLUTION[opts.quality ?? 'high'],
    colorAt: opts.colorAt ?? defaultColor,
  });
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'terrain';
  mesh.userData.triangles = geo.index.count / 3;
  return mesh;
}

const _rock = new THREE.Color(0x6b665c);

/**
 * Wraps a raw height function with trail carving, water-bed carving and bridge decks.
 * The returned function does not allocate and is safe to call every frame (collision). It includes the
 * walkable deck; `heightAt.ground` is the same without decks (use it to build the visible mesh).
 * @param {(x:number, z:number) => number} rawHeightAt
 * @param {{
 *  trail?: {trailHeightBlend: (x:number, z:number, h:number) => number},
 *  water?: {carve: (x:number, z:number, h:number) => number},
 *  decks?: (import('./crossing.js').Deck|null|undefined)[]
 * }} [opts]
 * @returns {(x:number, z:number) => number}
 */
export function makeHeightSampler(rawHeightAt, opts = {}) {
  const { trail, water } = opts;
  const decks = (opts.decks ?? []).filter(Boolean);
  const RAMP = 5;
  /** Terrain only (no walkable deck surface): use for the visible mesh so water stays visible under bridges. */
  function groundAt(x, z) {
    let h = rawHeightAt(x, z);
    if (trail) h = trail.trailHeightBlend(x, z, h);
    if (water) h = water.carve(x, z, h);
    for (let i = 0; i < decks.length; i++) {
      const dk = decks[i];
      const rx = x - dk.x, rz = z - dk.z;
      const a = Math.abs(rx * dk.dx + rz * dk.dz), c = Math.abs(-rx * dk.dz + rz * dk.dx);
      if (a <= dk.halfLength) {
        // Keep terrain under the planks (never poking through).
        if (c <= dk.halfWidth + 0.3 && h > dk.y - 0.1) h = dk.y - 0.1;
      } else if (a < dk.halfLength + RAMP) {
        // Smooth ramp from the deck end into the surrounding terrain.
        const w = (1 - smoothstep(0, RAMP, a - dk.halfLength)) * (1 - smoothstep(dk.halfWidth + 0.5, dk.halfWidth + 2.5, c));
        h += (dk.y - 0.1 - h) * w;
      }
    }
    return h;
  }
  function heightAt(x, z) {
    let h = groundAt(x, z);
    for (let i = 0; i < decks.length; i++) {
      const dk = decks[i];
      const rx = x - dk.x, rz = z - dk.z;
      if (Math.abs(rx * dk.dx + rz * dk.dz) <= dk.halfLength && Math.abs(-rx * dk.dz + rz * dk.dx) <= dk.halfWidth) h = dk.y;
    }
    return h;
  }
  heightAt.ground = groundAt;
  return heightAt;
}
