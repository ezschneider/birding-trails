import { createTrailSamples } from './trail-samples.js';

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Keeps the visitor within a corridor around the trail axis: `width` metres each side, widening to `wide`
 * around `zones` (stations, bridge). Near the edge an inward pull ramps up smoothly (no wall, no jitter);
 * a hard clamp at the limit is the safety net. Allocation-free per call.
 * @param {{trail: object, zones?: {x:number, z:number, radius:number}[], width?: number, wide?: number, soft?: number}} o
 */
export function createCorridor({ trail, zones = [], width = 9, wide = 14, soft = 2.5 }) {
  const samples = createTrailSamples(trail);
  const limitAt = (x, z) => {
    let w = 0;
    for (let i = 0; i < zones.length; i++) {
      const z0 = zones[i], d = Math.hypot(x - z0.x, z - z0.z);
      w = Math.max(w, 1 - smooth(z0.radius, z0.radius + 6, d));
    }
    return width + (wide - width) * w;
  };
  return {
    samples,
    /** Pushes pos ({x, z}) back inside the corridor. @param {number} dt seconds */
    push(pos, dt) {
      const r = samples.nearest(pos.x, pos.z);
      const limit = limitAt(pos.x, pos.z), edge = limit - soft;
      if (r.dist <= edge) return;
      const over = r.dist - edge;
      const k = Math.min(1, dt * 6) * (over / soft);        // stronger the further out
      let d = r.dist - over * k;
      if (d > limit) d = limit;
      const s = d / r.dist;
      pos.x = r.x + (pos.x - r.x) * s;
      pos.z = r.z + (pos.z - r.z) * s;
    },
  };
}
