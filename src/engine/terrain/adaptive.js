import * as THREE from 'three';
import { createPolylineIndex } from './polyline.js';

/**
 * Adaptive terrain tessellation: the ground is split into square blocks, each meshed as a regular grid whose
 * resolution depends on the distance to "focus" features (the trail, a stream...). Dense near the visitor path,
 * very coarse far away. Seams are watertight without skirts: along every block edge the FINER side snaps its
 * in-between vertices onto the linear interpolation of the COARSER side's edge samples (no T-junction cracks).
 */

/**
 * @typedef {object} TerrainFocus
 * @property {import('./polyline.js').Polyline} [polyline] focus along a polyline (e.g. `trail.polyline`)
 * @property {(x:number, z:number) => number} [distance] alternative: any distance function (Infinity when far)
 * @property {number} [radius=25] metres within which the finest level is used; coarser rings scale with it
 */

/**
 * @typedef {object} AdaptiveOptions
 * @property {TerrainFocus[]} focus features that need detail; a block uses the finest level any of them asks for
 * @property {number} [blockSize=8] block edge in metres (adapted so blocks tile the bounds exactly)
 * @property {number[]} [resolution=[16,8,4,2,1]] quads per block edge for each level (0 = finest);
 *   with blockSize 8 that is 0.5 / 1 / 2 / 4 / 8 m spacing
 * @property {number[]} [ranges=[25,45,70,110]] distances (in units of focus.radius = 25) where level k+1 starts
 * @property {(x:number, z:number, h:number, slope:number, out:THREE.Color) => void} colorAt
 */

/** Terrain resolution presets per quality (quads per 8 m block, finest first). */
export const ADAPTIVE_RESOLUTION = {
  high: [16, 8, 4, 2, 1],
  medium: [12, 6, 3, 2, 1],
  low: [8, 4, 2, 1, 1],
};

const NORMAL_EPS_MAX = 3;

/**
 * Builds the adaptive terrain geometry (build time only).
 * @param {(x:number, z:number) => number} heightAt
 * @param {import('./heightfield.js').Bounds} bounds
 * @param {AdaptiveOptions} o
 * @returns {THREE.BufferGeometry} indexed, with position / normal / color
 */
export function buildAdaptiveGeometry(heightAt, bounds, o) {
  const B = o.blockSize ?? 8;
  const resByLevel = o.resolution ?? ADAPTIVE_RESOLUTION.high;
  const ranges = o.ranges ?? [25, 45, 70, 110];
  const w = bounds.maxX - bounds.minX, d = bounds.maxZ - bounds.minZ;
  const nbx = Math.max(1, Math.ceil(w / B)), nbz = Math.max(1, Math.ceil(d / B));
  const bw = w / nbx, bd = d / nbz;
  const halfDiag = 0.5 * Math.hypot(bw, bd);
  const ref = ranges[0];

  // Distance functions (scaled so each focus' radius maps onto the finest range).
  const maxScale = ranges[ranges.length - 1] / ref;
  const feats = o.focus.map((f) => {
    const radius = f.radius ?? ref;
    let fn = f.distance;
    if (!fn && f.polyline) {
      const index = createPolylineIndex(f.polyline, radius * maxScale + halfDiag + 4);
      fn = (x, z) => index.query(x, z);
    }
    return { fn, k: ref / radius };
  }).filter((f) => f.fn);

  const level = new Uint8Array(nbx * nbz);
  const last = resByLevel.length - 1;
  for (let bz = 0; bz < nbz; bz++) {
    for (let bx = 0; bx < nbx; bx++) {
      const cx = bounds.minX + (bx + 0.5) * bw, cz = bounds.minZ + (bz + 0.5) * bd;
      let dEff = Infinity;
      for (let i = 0; i < feats.length; i++) {
        const dist = feats[i].fn(cx, cz);
        if (dist !== Infinity) dEff = Math.min(dEff, Math.max(0, dist - halfDiag) * feats[i].k);
      }
      let lv = 0;
      while (lv < ranges.length && dEff > ranges[lv]) lv++;
      level[bz * nbx + bx] = Math.min(lv, last);
    }
  }
  const resAt = (bx, bz) => (bx < 0 || bz < 0 || bx >= nbx || bz >= nbz) ? 0 : resByLevel[level[bz * nbx + bx]];

  let vCount = 0, iCount = 0;
  for (let k = 0; k < level.length; k++) {
    const r = resByLevel[level[k]];
    vCount += (r + 1) * (r + 1); iCount += r * r * 6;
  }
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), col = new Float32Array(vCount * 3);
  const idx = new Uint32Array(iCount);
  const c = new THREE.Color();
  let v = 0, m = 0;

  /** Height of the coarser neighbour's edge, linearly interpolated at fine index i (of r) given coarse res rn. */
  const snapped = (h0, h1, i, r, rn) => { // h0 = coarse sample at k, h1 at k+1 are looked up by caller
    return h0 + (h1 - h0) * ((i * rn) % r) / r;
  };

  for (let bz = 0; bz < nbz; bz++) {
    for (let bx = 0; bx < nbx; bx++) {
      const r = resAt(bx, bz);
      const x0 = bounds.minX + bx * bw, z0 = bounds.minZ + bz * bd;
      const sx = bw / r, sz = bd / r;
      // Neighbour resolutions: coarser neighbours force snapping on that edge.
      const rW = resAt(bx - 1, bz), rE = resAt(bx + 1, bz), rS = resAt(bx, bz - 1), rN = resAt(bx, bz + 1);
      const base = v;
      for (let j = 0; j <= r; j++) {
        for (let i = 0; i <= r; i++) {
          const x = x0 + i * sx, z = z0 + j * sz;
          let h = heightAt(x, z);
          let rEff = r;
          // edge snapping (finer side adapts to the coarser one)
          if (i === 0 && rW && rW < r) rEff = Math.min(rEff, rW);
          if (i === r && rE && rE < r) rEff = Math.min(rEff, rE);
          if (j === 0 && rS && rS < r) rEff = Math.min(rEff, rS);
          if (j === r && rN && rN < r) rEff = Math.min(rEff, rN);
          if (rEff < r) {
            // Snap along each coarser edge this vertex lies on (corners are coarse samples, so they stay exact).
            if (i === 0 || i === r) {
              const rn = i === 0 ? rW : rE;
              if (rn && rn < r && (j * rn) % r !== 0) {
                const k = Math.floor((j * rn) / r);
                h = snapped(heightAt(x, z0 + (k / rn) * bd), heightAt(x, z0 + ((k + 1) / rn) * bd), j, r, rn);
              }
            }
            if (j === 0 || j === r) {
              const rn = j === 0 ? rS : rN;
              if (rn && rn < r && (i * rn) % r !== 0) {
                const k = Math.floor((i * rn) / r);
                h = snapped(heightAt(x0 + (k / rn) * bw, z), heightAt(x0 + ((k + 1) / rn) * bw, z), i, r, rn);
              }
            }
          }
          const ex = Math.min(NORMAL_EPS_MAX, bw / rEff), ez = Math.min(NORMAL_EPS_MAX, bd / rEff);
          const dhx = (heightAt(x + ex, z) - heightAt(x - ex, z)) / (2 * ex);
          const dhz = (heightAt(x, z + ez) - heightAt(x, z - ez)) / (2 * ez);
          const il = 1 / Math.sqrt(dhx * dhx + 1 + dhz * dhz);
          const k3 = v * 3;
          pos[k3] = x; pos[k3 + 1] = h; pos[k3 + 2] = z;
          nor[k3] = -dhx * il; nor[k3 + 1] = il; nor[k3 + 2] = -dhz * il;
          o.colorAt(x, z, h, Math.sqrt(dhx * dhx + dhz * dhz), c);
          col[k3] = c.r; col[k3 + 1] = c.g; col[k3 + 2] = c.b;
          v++;
        }
      }
      const n = r + 1;
      for (let j = 0; j < r; j++) {
        for (let i = 0; i < r; i++) {
          const a = base + j * n + i, b = a + 1, cc = a + n, dd = cc + 1;
          idx[m++] = a; idx[m++] = cc; idx[m++] = b;
          idx[m++] = b; idx[m++] = cc; idx[m++] = dd;
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}
