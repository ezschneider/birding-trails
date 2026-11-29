import { createPolylineIndex } from './polyline.js';

/**
 * Detail zones around the trail. The visitor never gets close to anything beyond ~15 m, so flora cost is
 * concentrated near the path: `near` = full detail, `mid` = reduced density and far/impostor geometry only,
 * `far` = no individual plants (the painted backdrop takes over, see flora-kit/backdrop.js).
 *
 * @typedef {'near'|'mid'|'far'} ZoneName
 * @typedef {object} Zones
 * @property {(x:number, z:number) => number} distance metres to the trail axis (Infinity beyond `midMax`)
 * @property {(x:number, z:number) => ZoneName} zoneAt
 * @property {(x:number, z:number) => 0|1|2} zoneIndexAt 0 near, 1 mid, 2 far
 * @property {number} nearMax @property {number} midMax
 * @property {(mult: {near?:number, mid?:number, far?:number}, base?: (x:number, z:number) => number) =>
 *   ((x:number, z:number) => number)} densityAt builds a `densityAt` for `scatter()` from per-zone multipliers
 *   (default 1 / 0.35 / 0), optionally multiplied by a base density function
 */

/** Zone names indexed by zone index. */
export const ZONE_NAMES = Object.freeze(['near', 'mid', 'far']);

/**
 * @param {{polyline: import('./polyline.js').Polyline}} trail result of `createTrail`
 * @param {{nearMax?: number, midMax?: number}} [o] zone limits in metres (default 15 / 40)
 * @returns {Zones}
 */
export function createZones(trail, o = {}) {
  const nearMax = o.nearMax ?? 15, midMax = o.midMax ?? 40;
  const index = createPolylineIndex(trail.polyline, midMax);
  const distance = (x, z) => index.query(x, z);
  const zoneIndexAt = (x, z) => {
    const d = index.query(x, z);
    return d <= nearMax ? 0 : d <= midMax ? 1 : 2;
  };
  return {
    distance,
    zoneIndexAt,
    zoneAt: (x, z) => ZONE_NAMES[zoneIndexAt(x, z)],
    nearMax,
    midMax,
    densityAt(mult = {}, base) {
      const m = [mult.near ?? 1, mult.mid ?? 0.35, mult.far ?? 0];
      return base
        ? (x, z) => m[zoneIndexAt(x, z)] * base(x, z)
        : (x, z) => m[zoneIndexAt(x, z)];
    },
  };
}
