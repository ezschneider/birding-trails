import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toInstancedMeshes, scatter, ZONE_LOD } from '../../../engine/scatter.js';
import { applyWind } from '../../../engine/shaders/wind.js';
import { createFloraMaterial, createFoliageMaterial, forEachFoliageMaterial } from '../../../engine/flora-kit/index.js';
import { makeNoise2D } from '../../../engine/util/noise.js';
import * as mossModule from '../../../engine/shaders/moss.js';

/** Moss shader (engine/shaders/moss.js); guarded so flora still builds if the module changes. */
const applyMoss = mossModule.applyMoss ?? null;

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const UP = new THREE.Vector3(0, 1, 0);

/** Kept for call-site compatibility: wind.js reads `aWindWeight` directly.
 * @param {THREE.BufferGeometry} g
 * @returns {THREE.BufferGeometry}
 */
export function aliasWind(g) {
  return g;
}

/** Aliases the wind attribute on every geometry of a species. @param {import('../../../engine/flora-kit/variants.js').Species} sp */
export function prepSpecies(sp) {
  sp.near.forEach(aliasWind);
  sp.far?.forEach(aliasWind);
  return sp;
}

/**
 * Merges geometries (all produced by the flora kit, so attribute sets match).
 * @param {THREE.BufferGeometry[]} list
 */
export function merge(list) {
  const g = mergeGeometries(list.map(aliasWind), false);
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * Multiplies vertex colours by smooth noise (streaks on trunks, mottling on leaves).
 * @param {THREE.BufferGeometry} g
 * @param {() => number} rng
 * @param {{amount?: number, freq?: number, vertical?: number, hue?: number}} [o]
 *   vertical: noise stretch along Y (<1 = long vertical streaks); hue: warm/cool shift
 */
export function tintGeometry(g, rng, o = {}) {
  const noise = makeNoise2D(Math.floor(rng() * 1e9));
  const amount = o.amount ?? 0.25, f = o.freq ?? 2, vert = o.vertical ?? 0.3, hue = o.hue ?? 0;
  const pos = g.attributes.position, col = g.attributes.color;
  const ox = rng() * 100, oz = rng() * 100;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = noise((x + z * 0.7) * f + ox, y * f * vert + z * f * 0.6 + oz) * 0.7
      + noise((x - z) * f * 3.1 + oz, y * f * vert * 2.3 + ox) * 0.3;
    const k = 1 + n * amount;
    col.setXYZ(i, col.getX(i) * k * (1 + hue * n), col.getY(i) * k, col.getZ(i) * k * (1 - hue * n));
  }
  return g;
}

/**
 * Creates a flora material (Lambert) with moss and wind chained, wind last. Also returns the
 * matching depth material so shadows sway with the foliage.
 * @param {object} o
 * @param {number} [o.translucency=0]
 * @param {number|string} [o.color=0xffffff]
 * @param {THREE.Side} [o.side]
 * @param {boolean} [o.standard=false] use MeshStandardMaterial (specular)
 * @param {{color?:any, amount?:number, upFacing?:number}|null} [o.moss]
 * @param {{strength?:number, frequency?:number, flutter?:number}|null} [o.wind] null = static
 * @returns {{material: THREE.Material, depth: THREE.Material|null}}
 */
export function makeMaterial(o = {}) {
  const material = createFloraMaterial({
    lambert: !o.standard, translucency: o.translucency ?? 0, color: o.color, side: o.side, roughness: 0.9,
  });
  if (o.moss && applyMoss) applyMoss(material, o.moss);
  let depth = null;
  if (o.wind) {
    applyWind(material, { weight: 'attribute', flutter: 0.25, ...o.wind });
    depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    applyWind(depth, { weight: 'attribute', flutter: 0.25, ...o.wind });
  }
  return { material, depth };
}

/**
 * @typedef {object} LayerOpts
 * @property {number} [cellSize=64]
 * @property {number} [lodDistance]
 * @property {number} [cullDistance]
 * @property {boolean} [keepFar=false] keep far-zone transforms (distant impostor forest)
 * @property {boolean} [single=false] one huge cell: 1 draw per variant, no distance culling (small species only)
 * @property {boolean} [zoneLod=false] mid-zone instances use far/impostor geometry only (splits cells: use for heavy species)
 * @property {boolean} [cast=false] trunks/crowns cast shadows
 * @property {boolean} [receive=false]
 * @property {THREE.Material|null} [depth] custom depth material (wind-swaying shadows)
 */

/**
 * toInstancedMeshes plus shadow flags and the wind depth material.
 * @param {import('../../../engine/flora-kit/variants.js').Species|THREE.BufferGeometry[]} species
 * @param {import('../../../engine/scatter.js').Transform[]} transforms
 * @param {THREE.Material} material
 * @param {LayerOpts} [o]
 */
export function makeLayer(species, transforms, material, o = {}) {
  if (Array.isArray(species)) species.forEach(aliasWind); else prepSpecies(species);
  // Tag every transform with its detail zone; far-zone ones are dropped (the backdrop covers them).
  let list = transforms;
  if (activeZones) {
    list = [];
    for (const t of transforms) {
      if (t.zone === undefined) t.zone = activeZones.zoneIndexAt(t.x, t.z);
      if (t.zone < 2 || o.keepFar) list.push(t);
    }
  }
  let cellSize = o.cellSize, shift = null;
  if (o.single && list.length) {
    // One cell for the whole layer (few draw calls, no distance culling): shift the instances so their bounding box
    // centre sits in the middle of a huge cell, and move the group back. The camera is shifted the same way in update().
    cellSize = 4096;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const t of list) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); }
    shift = { x: 2048 - (x0 + x1) / 2, z: 2048 - (z0 + z1) / 2 };
    list = list.map((t) => ({ ...t, x: t.x + shift.x, z: t.z + shift.z }));
  }
  const layer = toInstancedMeshes(species, list, material, {
    cellSize, lodDistance: o.single ? 1e6 : o.lodDistance, cullDistance: o.single ? 1e6 : o.cullDistance,
    castShadow: !!o.cast, receiveShadow: !!o.receive, zoneLod: o.zoneLod ? ZONE_LOD : undefined, // zoneLod splits cells (more draw calls): only for heavy species
  });
  if (shift) {
    layer.group.position.set(-shift.x, 0, -shift.z);
    layer.group.updateMatrixWorld(true);
    const inner = layer.update, cam = new THREE.Vector3();
    layer.update = (c) => inner(cam.set(c.x + shift.x, c.y, c.z + shift.z));
  }
  if (o.depth) {
    for (const ch of layer.group.children) /** @type {THREE.Mesh} */ (ch).customDepthMaterial = o.depth;
  }
  return layer;
}

/**
 * Lowest ground height under a circular footprint (centre + 4 points). Sinking the base to it
 * guarantees nothing floats on slopes.
 * @param {(x:number,z:number)=>number} groundAt
 */
export function footprintMin(groundAt, x, z, r) {
  let m = groundAt(x, z);
  const a = groundAt(x + r, z), b = groundAt(x - r, z), c = groundAt(x, z + r), d = groundAt(x, z - r);
  if (a < m) m = a; if (b < m) m = b; if (c < m) m = c; if (d < m) m = d;
  return m;
}

/**
 * Sinks transforms to the lowest ground of their footprint.
 * @param {import('../../../engine/scatter.js').Transform[]} list
 * @param {(x:number,z:number)=>number} groundAt
 * @param {number} radius footprint radius at scale 1
 * @param {number} [sink=0.05]
 */
export function settle(list, groundAt, radius, sink = 0.05) {
  for (const t of list) t.y = footprintMin(groundAt, t.x, t.z, radius * t.sx) - sink;
  return list;
}

const _n = new THREE.Vector3();
/** Terrain normal at (x, z) by central differences (returns a shared vector). */
export function groundNormal(groundAt, x, z, e = 0.75) {
  return _n.set(groundAt(x - e, z) - groundAt(x + e, z), 2 * e, groundAt(x, z - e) - groundAt(x, z + e)).normalize();
}

/**
 * Builds a transform whose up-axis is blended toward the terrain normal, then yawed.
 * @returns {import('../../../engine/scatter.js').Transform}
 */
export function makeTransform(groundAt, x, z, o = {}) {
  const align = o.align ?? 0;
  const q = new THREE.Quaternion().setFromAxisAngle(UP, o.yaw ?? 0);
  if (align > 0) {
    const up = groundNormal(groundAt, x, z).lerp(UP, 1 - align).normalize();
    q.premultiply(new THREE.Quaternion().setFromUnitVectors(UP, up));
  }
  const s = o.scale ?? 1;
  return {
    x, y: o.y ?? groundAt(x, z), z, qx: q.x, qy: q.y, qz: q.z, qw: q.w,
    sx: s, sy: s * (o.scaleY ?? 1), sz: s, rand: o.rand ?? Math.random(),
  };
}

/**
 * Placement wrapper: applies the quality density multiplier and the shared terrain.
 * @param {object} env
 * @param {Partial<import('../../../engine/scatter.js').ScatterOptions> & {count:number}} o
 */
export function place(env, o) {
  return scatter({
    bounds: env.bounds, heightAt: env.groundAt, zones: env.zones, ...o,
    zoneDensity: { near: 1, mid: 0.3, far: 0, ...(o.zoneDensity || {}) },
    count: Math.max(1, Math.round(o.count * env.k * env.areaK)),
  });
}

/** @type {{zoneIndexAt:(x:number,z:number)=>number}|null} */
let activeZones = null;
/** Registers the detail zones used by {@link makeLayer} (called by createEnv). */
export function setActiveZones(z) { activeZones = z; }

/**
 * Distance-culled layer of static merged meshes, one per cell (draw call per visible cell). For geometry baked
 * against the terrain, such as litter cards that follow the ground height.
 * @param {Map<string, THREE.BufferGeometry[]>} cells key `"ix,iz"` -> geometries to merge
 * @param {number} cellSize
 * @param {THREE.Material} material
 * @param {number} cull metres from the camera to the cell centre (plus half a cell diagonal)
 */
export function makeBakedLayer(cells, cellSize, material, cull) {
  const group = new THREE.Group();
  const meshes = [];
  for (const [id, list] of cells) {
    const [ix, iz] = id.split(',').map(Number);
    const mesh = new THREE.Mesh(merge(list), material);
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    group.add(mesh);
    meshes.push({ cx: (ix + 0.5) * cellSize, cz: (iz + 0.5) * cellSize, mesh });
    for (const g of list) g.dispose();
  }
  let scale = 1;
  return {
    group,
    cellCount: meshes.length,
    instanceCount: meshes.length,
    visibleInstances: 0,
    update(cam) {
      const c = (cull * scale + cellSize * 0.71) ** 2;
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i], dx = m.cx - cam.x, dz = m.cz - cam.z;
        m.mesh.visible = dx * dx + dz * dz < c;
      }
    },
    setDistanceScale(v) { scale = v; },
    dispose() { for (const m of meshes) m.mesh.geometry.dispose(); group.clear(); },
  };
}

/** Variant index chosen by toInstancedMeshes for a transform. */
export const variantOf = (t, K) => Math.min(K - 1, Math.floor(t.rand * K));

/**
 * Atlas foliage material (cutout, double-sided) with optional moss and wind (wind last, on the
 * material and its depth material). Geometry must be built with `atlas` options.
 * @param {ReturnType<import('./env.js').createEnv>} env
 * @param {object} [o]
 * @param {boolean} [o.soft=false] crown clusters / trees with spherical normals
 * @param {number} [o.translucency=0.4]
 * @param {{color:any, amount?:number}|null} [o.underside]
 * @param {number} [o.alphaTest=0.45]
 * @param {{color?:any, amount?:number, upFacing?:number}|null} [o.moss]
 * @param {{strength?:number, frequency?:number, flutter?:number}|null} [o.wind]
 */
export function makeFoliage(env, o = {}) {
  const material = createFoliageMaterial({
    atlas: env.atlas, softNormals: !!o.soft, translucency: o.translucency ?? 0.4,
    underside: o.underside ?? null, alphaTest: o.alphaTest ?? 0.45, alphaToCoverage: false,
  });
  if (o.moss && applyMoss) applyMoss(material, o.moss);
  if (o.wind) forEachFoliageMaterial(material, (m) => applyWind(m, { weight: 'attribute', flutter: 0.25, ...o.wind }));
  return material;
}

/**
 * Blends vertex normals toward world up (sky-lit crowns: no black undersides or back faces from above).
 * @param {THREE.BufferGeometry} g
 * @param {number} k 0..1
 */
export function liftNormals(g, k) {
  const n = g.attributes.normal;
  if (!n) return g;
  for (let i = 0; i < n.count; i++) {
    const x = n.getX(i) * (1 - k), y = n.getY(i) * (1 - k) + k, z = n.getZ(i) * (1 - k);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(i, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
  return g;
}
