import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './util/rng.js';

/**
 * Deterministic instanced placement for flora/rocks, plus static InstancedMesh layers.
 *
 * Draw-call tradeoff: one InstancedMesh per (spatial cell x variant x LOD). Cells give cheap
 * distance culling and tight frustum bounds, but multiply draw calls. Default cell size is
 * 64 m: a 400x400 m trail has ~40 occupied cells, so a 3-variant species costs about 120 draw
 * calls before culling and ~30-50 with a 120 m cull distance. Use bigger cells (96-128) for
 * species that are visible far away, smaller (32-48) for dense ground cover with a short
 * cull distance. LOD/cull switches happen per cell (not per instance), with hysteresis.
 */

/**
 * @typedef {object} Transform
 * @property {number} x @property {number} y @property {number} z position
 * @property {number} qx @property {number} qy @property {number} qz @property {number} qw rotation
 * @property {number} sx @property {number} sy @property {number} sz scale
 * @property {number} rand stable random in [0,1), used to pick the variant
 * @property {number} [zone] 0 near, 1 mid, 2 far (set when `zones` was given)
 */

/**
 * @typedef {object} ScatterOptions
 * @property {{minX:number,maxX:number,minZ:number,maxZ:number}} bounds
 * @property {number} count target number of instances (an upper bound; fewer if rejected)
 * @property {number|(() => number)} [rng=1] seed or rng function
 * @property {(x:number,z:number)=>number} [densityAt] acceptance probability 0..1 (default 1)
 * @property {number} [minSpacing=0] minimum distance between accepted points (m)
 * @property {(x:number,z:number)=>boolean} [avoid] true = reject (e.g. `distanceToTrail(x,z) < 2`)
 * @property {(x:number,z:number)=>number} heightAt terrain height
 * @property {number} [slopeMax=Math.PI/2] reject steeper terrain (radians from horizontal)
 * @property {number} [alignToNormal=0] 0..1: blend of the instance up-axis toward the terrain normal
 * @property {[number, number]} [scaleRange=[1,1]] uniform scale range
 * @property {[number, number]} [scaleYRange] extra vertical scale multiplier range
 * @property {number} [rotationRandom=Math.PI*2] random yaw range (0 = no yaw)
 * @property {number} [tiltRandom=0] random extra tilt (radians)
 * @property {number} [yOffset=0] added to the terrain height
 * @property {{zoneIndexAt:(x:number,z:number)=>number}} [zones] from `createZones(trail)`: enables per-zone density
 *   (`zoneDensity`) and tags each transform with `zone` (0 near, 1 mid, 2 far). Note `count` is spread over all
 *   `bounds`, so with zones pass a bounds/count pair sized for the near+mid area.
 * @property {{near?:number, mid?:number, far?:number}} [zoneDensity] acceptance multipliers per zone (default 1/0.35/0)
 */

/**
 * Default minimum LOD level per zone for {@link toInstancedMeshes} (`zoneLod`): near instances may use any level,
 * mid instances only far/impostor geometry (levels 1+), far-zone instances are normally never scattered.
 */
export const ZONE_LOD = Object.freeze([0, 1, 1]);

/** Cell-size multiplier per quality level: bigger cells mean fewer draw calls (applied to cell sizes below 1024 m). */
export const QUALITY_CELL_SCALE = Object.freeze({ high: 1, medium: 1.5, low: 2 });
/** Cells with at most this many instances are baked into one merged mesh per LOD level (0 = never). */
export const QUALITY_BAKE_MAX = Object.freeze({ high: 0, medium: 12, low: 40 });
/** Casting flora stops casting shadows beyond this distance (m) per quality level. */
export const QUALITY_SHADOW_DISTANCE = Object.freeze({ high: 90, medium: 70, low: 60 });
/**
 * Largest cell size (m, before QUALITY_CELL_SCALE) of a shadow-casting layer. LOD and shadow decisions are per cell, so a huge cell
 * would flip near -> far -> impostor (impostors never cast) for every tree in it at once and all shadows would pop off.
 */
export const MAX_CAST_CELL = 64;
let defaultQuality = 'high';
/**
 * Sets the quality level used by {@link toInstancedMeshes} when `o.quality` is not given. Call before building flora.
 * @param {'high'|'medium'|'low'} q
 */
export function setScatterQuality(q) { defaultQuality = QUALITY_CELL_SCALE[q] ? q : 'high'; }

const UP = new THREE.Vector3(0, 1, 0);
const _qa = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _n = new THREE.Vector3();
const _axis = new THREE.Vector3();

/**
 * Poisson-ish placement: jittered grid candidates (shuffled), rejected by density, trail
 * clearance, slope and minimum spacing. Deterministic for a given seed. Build-time only.
 * @param {ScatterOptions} o
 * @returns {Transform[]}
 */
export function scatter(o) {
  const rng = typeof o.rng === 'function' ? o.rng : mulberry32(o.rng ?? 1);
  const b = o.bounds;
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  const cell = Math.max(0.25, Math.sqrt((w * d) / Math.max(1, o.count)) * 0.7);
  const nx = Math.max(1, Math.ceil(w / cell)), nz = Math.max(1, Math.ceil(d / cell));
  const order = new Uint32Array(nx * nz);
  for (let i = 0; i < order.length; i++) order[i] = i;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = order[i]; order[i] = order[j]; order[j] = t;
  }
  const sp = o.minSpacing || 0, sp2 = sp * sp;
  /** @type {Map<number, number[]>} */
  const grid = new Map();
  const key = (ix, iz) => ix * 73856093 ^ iz * 19349663;
  const slopeMax = o.slopeMax ?? Math.PI / 2;
  const [s0, s1] = o.scaleRange || [1, 1];
  const yaw = o.rotationRandom ?? Math.PI * 2, tilt = o.tiltRandom ?? 0, align = o.alignToNormal ?? 0;
  const out = [];
  const needNormal = align > 0 || slopeMax < Math.PI / 2;
  const zd = o.zoneDensity || {};
  const zoneMult = [zd.near ?? 1, zd.mid ?? 0.35, zd.far ?? 0];

  for (let k = 0; k < order.length && out.length < o.count; k++) {
    const ci = order[k] % nx, cj = (order[k] / nx) | 0;
    const x = b.minX + (ci + rng()) * cell, z = b.minZ + (cj + rng()) * cell;
    const roll = rng(); // always consume to keep determinism independent of rejections
    if (x > b.maxX || z > b.maxZ) continue;
    let zone = 0;
    if (o.zones) {
      zone = o.zones.zoneIndexAt(x, z);
      if (roll > zoneMult[zone]) continue;
    }
    if (o.densityAt && roll > o.densityAt(x, z)) continue;
    if (o.avoid && o.avoid(x, z)) continue;
    const y = o.heightAt(x, z);
    if (needNormal) {
      const e = 0.75;
      _n.set(o.heightAt(x - e, z) - o.heightAt(x + e, z), 2 * e, o.heightAt(x, z - e) - o.heightAt(x, z + e)).normalize();
      if (Math.acos(_n.y) > slopeMax) continue;
    }
    if (sp > 0) {
      const gx = Math.floor(x / sp), gz = Math.floor(z / sp);
      let ok = true;
      for (let a = -1; a <= 1 && ok; a++) {
        for (let c = -1; c <= 1 && ok; c++) {
          const list = grid.get(key(gx + a, gz + c));
          if (!list) continue;
          for (let q = 0; q < list.length; q++) {
            const t = out[list[q]];
            if ((t.x - x) ** 2 + (t.z - z) ** 2 < sp2) { ok = false; break; }
          }
        }
      }
      if (!ok) continue;
      const kk = key(gx, gz);
      const list = grid.get(kk);
      if (list) list.push(out.length); else grid.set(kk, [out.length]);
    }
    // Orientation: align up-axis (blended), then yaw around it, then random tilt.
    _qa.setFromAxisAngle(UP, (rng() - 0.5) * yaw);
    if (align > 0) {
      const up = _n.lerp(UP, 1 - align).normalize();
      _qb.setFromUnitVectors(UP, up);
      _qa.premultiply(_qb);
    }
    if (tilt > 0) {
      _axis.set(rng() - 0.5, 0, rng() - 0.5).normalize();
      _qb.setFromAxisAngle(_axis, rng() * tilt);
      _qa.premultiply(_qb);
    }
    const s = s0 + (s1 - s0) * rng();
    const sy = o.scaleYRange ? o.scaleYRange[0] + (o.scaleYRange[1] - o.scaleYRange[0]) * rng() : 1;
    out.push({
      x, y: y + (o.yOffset || 0), z, qx: _qa.x, qy: _qa.y, qz: _qa.z, qw: _qa.w,
      sx: s, sy: s * sy, sz: s, rand: rng(), zone,
    });
  }
  return out;
}

/**
 * @typedef {object} FloraLayer
 * @property {THREE.Group} group add to the scene
 * @property {(camera: THREE.Vector3) => void} update call once per frame (allocation-free)
 * @property {(scale: number, lodScale?: number) => void} setDistanceScale multiplies cull distances by `scale` and
 *   LOD-switch distances by `lodScale` (defaults to `scale`); see QUALITY_DISTANCE_SCALE / QUALITY_LOD_SCALE
 * @property {number} cellCount occupied cells
 * @property {number} instanceCount total instances
 * @property {number} visibleInstances instances in cells currently drawn (any LOD), refreshed by `update`
 * @property {() => void} dispose frees instance buffers (geometries belong to the species)
 */

/** Relative width of the hysteresis band around each LOD/cull distance. */
const LOD_HYSTERESIS = 0.06;

/**
 * Builds static InstancedMeshes (matrices written once) grouped into square cells.
 * LOD levels per cell: 0 near, 1 far, 2 impostor, 3 culled. Decided from the cell centre distance (non-casting
 * layers) or the nearest cell edge (casting layers, whose cells are also capped at MAX_CAST_CELL, so no tree
 * near the camera ever drops to a non-casting level); cull always uses the nearest edge. Hysteresis keeps a cell
 * from flickering between levels; visibility flags are only written when a cell changes level. Shadows: near and far meshes cast, impostors never do.
 * If `material.userData.depthMaterial` exists (createFoliageMaterial) it becomes each mesh's
 * `customDepthMaterial` so shadows get alpha holes.
 * @param {THREE.BufferGeometry|THREE.BufferGeometry[]|import('./flora-kit/variants.js').Species} species
 *   one geometry, K variant geometries, or a Species with far / impostor LOD
 * @param {Transform[]} transforms from {@link scatter}
 * @param {THREE.Material} material e.g. createFloraMaterial() or createFoliageMaterial()
 * @param {object} [o]
 * @param {number} [o.cellSize=64] metres (before the quality multiplier QUALITY_CELL_SCALE); see the module note
 * @param {{x:number,z:number}} [o.cellOrigin] offset of the cell grid (default 0,0); cells span origin + i * cellSize
 * @param {'high'|'medium'|'low'} [o.quality] default: set by {@link setScatterQuality}. Scales cell size, enables baking of
 *   sparse cells (QUALITY_BAKE_MAX) and, on low, collapses LOD: near mesh, then the impostor (the far level is skipped)
 * @param {number} [o.bakeMax] cells with at most this many instances become one merged mesh per LOD level (1 draw instead of
 *   one per variant; per-instance wind still works since the shader reads an identity instanceMatrix)
 * @param {number} [o.shadowDistance=QUALITY_SHADOW_DISTANCE] casting meshes stop casting beyond this camera distance (hysteresis, per cell)
 * @param {number} [o.lodDistance] overrides species.lodDistance (near -> far)
 * @param {number} [o.impostorDistance] overrides species.impostorDistance (far -> impostor)
 * @param {number} [o.cullDistance] overrides species.cullDistance
 * @param {readonly number[]} [o.zoneLod] minimum LOD level per transform zone (see {@link ZONE_LOD}); transforms are
 *   split into separate cells per minimum level. A level the species lacks falls back to the next more detailed one.
 * @param {boolean} [o.castShadow=false]
 * @param {boolean} [o.receiveShadow=false]
 * @returns {FloraLayer}
 */
export function toInstancedMeshes(species, transforms, material, o = {}) {
  /** @type {import('./flora-kit/variants.js').Species} */
  const sp = species instanceof THREE.BufferGeometry
    ? { near: [species], far: null, lodDistance: Infinity, cullDistance: Infinity }
    : Array.isArray(species)
      ? { near: species, far: null, lodDistance: Infinity, cullDistance: Infinity }
      : species;
  const K = sp.near.length;
  const quality = o.quality && QUALITY_CELL_SCALE[o.quality] ? o.quality : defaultQuality;
  const baseCell = o.castShadow && (o.cellSize ?? 64) < 1024 ? Math.min(o.cellSize ?? 64, MAX_CAST_CELL) : o.cellSize ?? 64;
  const cellSize = baseCell < 1024 ? baseCell * QUALITY_CELL_SCALE[quality] : baseCell;
  const ox = o.cellOrigin?.x ?? 0, oz = o.cellOrigin?.z ?? 0;
  const bakeMax = o.bakeMax ?? QUALITY_BAKE_MAX[quality];
  const shadowDist = o.shadowDistance ?? QUALITY_SHADOW_DISTANCE[quality];
  const collapse = quality === 'low' && !!sp.far && !!sp.impostor;
  const baseLod = o.lodDistance ?? sp.lodDistance, baseCull = o.cullDistance ?? sp.cullDistance;
  const baseImp = o.impostorDistance ?? sp.impostorDistance ?? Infinity;
  const group = new THREE.Group();
  const depthMat = material.userData && material.userData.depthMaterial || null;

  const zoneLod = o.zoneLod || null;
  /** @type {Map<string, Transform[][]>} */
  const cells = new Map();
  for (const t of transforms) {
    const minLv = zoneLod ? zoneLod[t.zone ?? 0] ?? 0 : 0;
    const id = Math.floor((t.x - ox) / cellSize) + ',' + Math.floor((t.z - oz) / cellSize) + ',' + minLv;
    let c = cells.get(id);
    if (!c) { c = []; for (let k = 0; k < K; k++) c.push([]); cells.set(id, c); }
    c[Math.min(K - 1, Math.floor(t.rand * K))].push(t);
  }

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const make = (geo, list, cast) => {
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      mesh.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.set(t.qx, t.qy, t.qz, t.qw), s.set(t.sx, t.sy, t.sz)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = cast;
    mesh.receiveShadow = !!o.receiveShadow;
    if (depthMat) mesh.customDepthMaterial = depthMat;
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  };

  const bakedGeos = [];
  /** One merged mesh (identity instance) from several variant lists; null when the geometries are incompatible. */
  const bake = (geos, lists, cast) => {
    const parts = [];
    for (let k = 0; k < lists.length; k++) {
      for (const t of lists[k]) {
        parts.push(geos[k].clone().applyMatrix4(m.compose(p.set(t.x, t.y, t.z), q.set(t.qx, t.qy, t.qz, t.qw), s.set(t.sx, t.sy, t.sz))));
      }
    }
    const merged = parts.length ? mergeGeometries(parts, false) : null;
    for (const g of parts) g.dispose();
    if (!merged) return null;
    const mesh = new THREE.InstancedMesh(merged, material, 1);
    mesh.setMatrixAt(0, m.identity());
    mesh.castShadow = cast;
    mesh.receiveShadow = !!o.receiveShadow;
    if (depthMat) mesh.customDepthMaterial = depthMat;
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingSphere();
    group.add(mesh);
    bakedGeos.push(merged);
    return mesh;
  };

  const hasFar = !!sp.far, hasImp = !!sp.impostor;
  /** @type {{cx:number, cz:number, r:number, n:number, level:number, lv:THREE.InstancedMesh[][]}[]} */
  const cellList = [];
  for (const [id, lists] of cells) {
    const [ix, iz, minLv] = id.split(',').map(Number);
    const near = [], far = [], imp = [];
    let n = 0;
    for (let k = 0; k < K; k++) n += lists[k].length;
    const cast = !!o.castShadow;
    const buildFar = hasFar && !collapse;
    let baked = false;
    if (n <= bakeMax && n > 0) {
      const a = bake(sp.near, lists, cast);
      const f = a && buildFar ? bake(sp.far, lists, cast) : null;
      const im = a && hasImp ? bake(sp.impostor, lists, false) : null;
      if (a && (!buildFar || f) && (!hasImp || im)) {
        near.push(a); if (f) far.push(f); if (im) imp.push(im);
        baked = true;
      } else for (const mesh of [a, f, im]) if (mesh) { group.remove(mesh); mesh.dispose(); }
    }
    if (!baked) {
      for (let k = 0; k < K; k++) {
        if (!lists[k].length) continue;
        near.push(make(sp.near[k], lists[k], cast));
        if (buildFar) far.push(make(sp.far[k], lists[k], cast));
        if (hasImp) imp.push(make(sp.impostor[k], lists[k], false));
      }
    }
    cellList.push({ cx: ox + (ix + 0.5) * cellSize, cz: oz + (iz + 0.5) * cellSize, r: cellSize * 0.7072, n, level: -1, shown: -1, minLv, cast: cast ? 1 : -1, lv: [near, far, imp] });
  }
  // start hidden; the first update() picks the levels
  for (const ch of group.children) ch.visible = false;

  let scale = 1, lodScale = 1;
  const thr = new Float32Array(3); // boundary distance after level 0, 1, 2 (level 2 -> culled)
  let visibleInstances = 0;
  const layer = {
    group,
    update(cam) {
      const cull = baseCull * scale, imp = baseImp * lodScale, lod = baseLod * lodScale;
      // absent levels collapse onto the next boundary so the loop below steps straight through them
      thr[2] = cull;
      thr[1] = hasImp ? Math.min(imp, cull) : cull;
      thr[0] = hasFar ? Math.min(lod, thr[1]) : thr[1];
      if (collapse) thr[0] = Math.min(lod, thr[1]); // low: near -> impostor directly (no far meshes exist)
      let vis = 0;
      for (let i = 0; i < cellList.length; i++) {
        const c = cellList[i];
        const dx = c.cx - cam.x, dz = c.cz - cam.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        const dEdge = d - c.r;
        let lv = c.level < 0 ? 0 : c.level;
        // move outward when clearly beyond a boundary, inward when clearly inside it (hysteresis)
        // casting cells decide every level from their nearest edge: nothing close to the camera may lose its shadow
        const dl = c.cast === -1 ? d : dEdge;
        while (lv < 3 && (lv === 2 ? dEdge : dl) > thr[lv] * (1 + LOD_HYSTERESIS)) lv++;
        while (lv > 0 && (lv === 3 ? dEdge : dl) < thr[lv - 1] * (1 - LOD_HYSTERESIS)) lv--;
        c.level = lv;
        const shown = lv === 3 ? 3 : lv < c.minLv ? c.minLv : lv; // zone minimum LOD (mid zone: far/impostor only)
        if (shown !== c.shown) {
          c.shown = shown;
          // levels without meshes fall back to the next more detailed one
          let eff = shown;
          if (eff === 2 && !hasImp) eff = 1;
          if (eff === 1 && !(hasFar && !collapse)) eff = collapse ? 2 : 0;
          for (let L = 0; L < 3; L++) {
            const arr = c.lv[L], on = L === eff;
            for (let k = 0; k < arr.length; k++) arr[k].visible = on;
          }
        }
        // shadow casting only near the camera (hysteresis); flags are written on change only
        if (c.cast !== -1 && shadowDist !== Infinity) {
          const want = d - c.r < shadowDist * (c.cast === 1 ? 1 + LOD_HYSTERESIS : 1 - LOD_HYSTERESIS);
          if ((want ? 1 : 0) !== c.cast) {
            c.cast = want ? 1 : 0;
            for (let L = 0; L < 2; L++) { const arr = c.lv[L]; for (let k = 0; k < arr.length; k++) arr[k].castShadow = want; }
          }
        }
        if (lv < 3) vis += c.n;
      }
      layer.visibleInstances = vis;
    },
    setDistanceScale(v, lodV = v) { scale = v; lodScale = lodV; },
    cellCount: cellList.length,
    instanceCount: transforms.length,
    visibleInstances: 0,
    dispose() {
      for (const ch of group.children) /** @type {THREE.InstancedMesh} */ (ch).dispose();
      group.clear();
      for (const g of bakedGeos) g.dispose();
    },
  };
  return layer;
}
