import { mulberry32 } from '../util/rng.js';
import { resolveSpots } from '../atmosphere/spots.js';

/**
 * Per-habitat station recipe.
 *  offsets: lateral distances from the trail to try (m); height: frame centre above ground (number or [min,max]);
 *  width: photo width (m); kind: 'post' | 'trunk' | 'floating'; radius: flora clearance around the base;
 *  viewDist: how far in front of the station the visitor is placed (m); interact: prompt radius (m).
 */
const HABITATS = {
  ground: { offsets: [2.7, 3.3, 4, 2.3], height: 0.95, width: 0.95, kind: 'post', radius: 1.7, viewDist: 2.8, interact: 4.2 },
  understory: { offsets: [3.4, 4.2, 5, 3], height: 1.5, width: 1.05, kind: 'post', radius: 2.2, viewDist: 3.2, interact: 4.5 },
  trunk: { offsets: [4, 4.8, 5.6, 3.6], height: 2.9, width: 1.15, kind: 'trunk', radius: 1.8, viewDist: 3.8, interact: 4.5 },
  canopy: { offsets: [5.4, 6.4, 7.4, 4.8], height: [7.5, 9.5], width: 2.4, kind: 'floating', radius: 3.2, viewDist: 99, interact: 9 },
  water: { offsets: [3.2, 4], height: 1.1, width: 1.05, kind: 'post', radius: 1.8, viewDist: 3.4, interact: 5.5 },
  clearing: { offsets: [0, 1.5, 2.5], height: 1.25, width: 1.3, kind: 'post', radius: 2, viewDist: 3.6, interact: 5 },
  'open-field': { offsets: [3, 4.5, 6], height: 1.3, width: 1.6, kind: 'post', radius: 2, viewDist: 4, interact: 5.5 },
  sky: { offsets: [8, 10, 12], height: [13, 18], width: 3.2, kind: 'floating', radius: 3.2, viewDist: 99, interact: 14 },
};

/**
 * @typedef {object} Station
 * @property {number} index position in birds.json
 * @property {import('./birds.js').Bird} bird
 * @property {string} habitat
 * @property {'post'|'trunk'|'floating'} kind
 * @property {number} x base position
 * @property {number} z
 * @property {number} groundY
 * @property {number} centerY photo centre height (world)
 * @property {number} width photo width (m)
 * @property {{x:number, z:number}} facing unit vector the photo faces (toward the visitor)
 * @property {{x:number, z:number}} view where the visitor stands to look at it
 * @property {number} interact prompt radius
 * @property {{x:number, z:number, radius:number}[]} clearance discs flora must avoid
 */

/**
 * Plans one station per bird, in trail order, spaced out, placed by habitat. Needs only terrain
 * (no flora): the clearance discs are handed to the flora builder (`ctx.stationClearance`).
 * @param {{terrain: object, birds: import('./birds.js').Bird[], atmosphere?: object, seed?: number}} opts
 * @returns {Station[]}
 */
export function planStations({ terrain, birds, atmosphere, seed = 7 }) {
  const rng = mulberry32(seed);
  const trail = terrain.trail;
  const ground = terrain.groundAt ?? terrain.heightAt;
  const bounds = terrain.bounds;
  const bodies = terrain.water?.bodies ?? [];
  const n = birds.length;
  const clearings = resolveSpots(atmosphere?.shafts?.spots, terrain);
  const crossing = terrain.crossing?.deck ?? null;
  const deckR = crossing ? Math.max(crossing.halfLength ?? 5, 5) : 0; // keep stations clear of the bridge
  const streamHalf = (bodies[0]?.width ?? 2.6) / 2;

  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  /** Trail point and unit tangent at arc position t (0..1), written into P. */
  function sample(t) {
    const s = trail.sampleTrail(t);
    P.x = s.position.x; P.z = s.position.z; P.tx = s.tangent.x; P.tz = s.tangent.z;
    const l = Math.hypot(P.tx, P.tz) || 1;
    P.tx /= l; P.tz /= l;
    return P;
  }

  /** Nearest point on any water polyline: {x, z, d}. */
  const NS = { x: 0, z: 0, d: Infinity, tx: 0, tz: 0 };
  function nearestWater(x, z, avoidDeck = false) {
    NS.d = Infinity;
    for (const b of bodies) {
      const pl = b.polyline;
      if (!pl) continue;
      for (let i = 0; i < pl.count - 1; i++) {
        const ax = pl.x[i], az = pl.z[i], bx = pl.x[i + 1] - ax, bz = pl.z[i + 1] - az;
        const u = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
        const px = ax + bx * u, pz = az + bz * u, d = Math.hypot(x - px, z - pz);
        if (avoidDeck && crossing && Math.hypot(px - crossing.x, pz - crossing.z) < deckR + 2.5) continue; // not under the bridge
        if (d < NS.d) { const sl = Math.hypot(bx, bz) || 1; NS.d = d; NS.x = px; NS.z = pz; NS.tx = bx / sl; NS.tz = bz / sl; }
      }
    }
    return NS;
  }

  const placed = [];
  const inBounds = (x, z) => x > bounds.minX + 8 && x < bounds.maxX - 8 && z > bounds.minZ + 8 && z < bounds.maxZ - 8;
  const slopeOk = (x, z) => {
    const h = ground(x, z);
    return Math.abs(ground(x + 1.5, z) - h) < 1 && Math.abs(ground(x - 1.5, z) - h) < 1
      && Math.abs(ground(x, z + 1.5) - h) < 1 && Math.abs(ground(x, z - 1.5) - h) < 1;
  };
  const valid = (x, z, minTrail, minStream) => {
    if (!inBounds(x, z)) return false;
    if (trail.distanceToTrail(x, z) < minTrail) return false;
    if (terrain.water.streamDistance(x, z) < minStream) return false;
    if (crossing && Math.hypot(x - crossing.x, z - crossing.z) < deckR + 2) return false;
    for (const s of placed) if (Math.hypot(x - s.x, z - s.z) < 9) return false;
    return slopeOk(x, z);
  };

  // Even slots along the trail with jitter; the water bird takes the slot nearest to the stream.
  const step = 0.84 / n;
  const slots = [];
  for (let i = 0; i < n; i++) slots.push(Math.min(0.93, Math.max(0.07, 0.08 + step * (i + 0.5) + (rng() - 0.5) * step * 0.4)));
  const assign = new Array(n);
  const waterIdx = birds.findIndex((b) => b.habitat === 'water');
  if (waterIdx >= 0 && bodies.length) {
    const waterD = (t) => {
      sample(t);
      if (crossing && Math.hypot(P.x - crossing.x, P.z - crossing.z) < deckR + 4) return Infinity;
      return nearestWater(P.x, P.z, true).d;
    };
    if (waterD(slots[waterIdx]) > 14) {
      let bestT = slots[waterIdx], bestD = Infinity;
      for (let t = 0.07; t <= 0.93; t += 0.004) { const d = waterD(t); if (d < bestD) { bestD = d; bestT = t; } }
      let k = 0;
      for (let i = 1; i < n; i++) if (Math.abs(slots[i] - bestT) < Math.abs(slots[k] - bestT)) k = i;
      const rest = slots.filter((_, i) => i !== k)
        .map((t) => (Math.abs(t - bestT) < 0.05 ? bestT + 0.05 * (t < bestT ? -1 : 1) : t)).sort((a, b) => a - b);
      let r = 0;
      for (let i = 0; i < n; i++) assign[i] = i === waterIdx ? bestT : rest[r++];
    }
  }
  for (let i = 0; i < n; i++) if (assign[i] === undefined) assign[i] = slots[i];

  const out = [];
  for (let i = 0; i < n; i++) {
    const bird = birds[i];
    const habitat = HABITATS[bird.habitat] ? bird.habitat : 'ground';
    const rec = HABITATS[habitat];
    const prefSide = (i % 2 === 0 ? 1 : -1) * (rng() < 0.2 ? -1 : 1);
    let spot = null;

    if (habitat === 'water' && bodies.length) spot = placeWater(assign[i]);
    if (!spot && habitat === 'clearing' && clearings.length) spot = placeClearing(assign[i]);
    if (!spot) spot = placeBeside(assign[i], rec, prefSide, habitat, false);
    if (!spot) spot = placeBeside(assign[i], { ...rec, offsets: [2.6, 3.4] }, prefSide, 'fallback', true);

    const y = ground(spot.x, spot.z);
    const hh = Array.isArray(rec.height) ? rec.height[0] + (rec.height[1] - rec.height[0]) * rng() : rec.height;
    let fx = spot.ax - spot.x, fz = spot.az - spot.z;
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl; fz /= fl;
    const vd = Math.min(rec.viewDist, fl);
    const st = {
      index: i, bird, habitat, kind: rec.kind, x: spot.x, z: spot.z, groundY: y, centerY: y + hh, width: rec.width,
      facing: { x: fx, z: fz }, view: { x: spot.x + fx * vd, z: spot.z + fz * vd }, interact: rec.interact, clearance: [],
    };
    st.clearance.push({ x: st.x, z: st.z, radius: rec.radius });
    const lineR = rec.kind === 'floating' ? 1.8 : 1.4;
    for (let d = 1.6; d < vd; d += 1.6) st.clearance.push({ x: st.x + fx * d, z: st.z + fz * d, radius: lineR });
    st.clearance.push({ x: st.view.x, z: st.view.z, radius: 1.3 });
    placed.push(st);
    out.push(st);
  }
  return out;

  /** Beside the trail at the slot, nudging along it and trying both sides and several offsets. */
  function placeBeside(t0, rec, side, habitat, loose) {
    const minStream = habitat === 'trunk' || habitat === 'canopy' ? 3 : 2.6;
    for (let k = 0; k <= 8; k++) {
      const t = t0 + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.008);
      sample(Math.min(0.95, Math.max(0.05, t)));
      const px = P.x, pz = P.z, nx = -P.tz, nz = P.tx;
      for (const sd of [side, -side]) {
        for (const off of rec.offsets) {
          const x = px + nx * sd * off, z = pz + nz * sd * off;
          const ok = loose ? terrain.water.streamDistance(x, z) > 1.8 : valid(x, z, off * 0.7, minStream);
          if (ok) return { x, z, ax: px, az: pz };
        }
      }
    }
    return null;
  }

  /** On the bank of the nearest stream point, facing the trail. */
  function placeWater(t) {
    sample(t);
    const w = nearestWater(P.x, P.z, true);
    if (w.d === Infinity || w.d > 40) return null;
    const px = P.x, pz = P.z, sx = w.x, sz = w.z, tx = w.tx, tz = w.tz;
    const dx = (px - sx) / (w.d || 1), dz = (pz - sz) / (w.d || 1);
    // On the bank, ~1.2 m from the water edge. The sign faces a point up or down the bank (and a little toward the
    // trail) so the visitor looking at it has the creek running right behind it.
    for (const extra of [1.2, 1.6, 2.2]) {
      const off = streamHalf + extra;
      const x = sx + dx * off, z = sz + dz * off;
      if (!inBounds(x, z) || (crossing && Math.hypot(x - crossing.x, z - crossing.z) < deckR + 0.5)) continue;
      if (terrain.water.streamDistance(x, z) < streamHalf + 0.4) continue;
      if (placed.some((s) => Math.hypot(x - s.x, z - s.z) < 9)) continue;
      for (const sgn of [1, -1]) {
        let fx = dx * 0.5 + tx * sgn * 0.85, fz = dz * 0.5 + tz * sgn * 0.85;
        const fl = Math.hypot(fx, fz) || 1;
        fx /= fl; fz /= fl;
        const vx = x + fx * 3.4, vz = z + fz * 3.4;
        if (terrain.water.streamDistance(vx, vz) < 1.9) continue;
        if (crossing && Math.hypot(vx - crossing.x, vz - crossing.z) < deckR) continue;
        return { x, z, ax: x + fx * 4, az: z + fz * 4 };
      }
    }
    return null;
  }

  /** At the clearing nearest to the slot, offset from its centre toward the trail. */
  function placeClearing(t) {
    sample(t);
    let best = null, bd = Infinity;
    for (const c of clearings) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } }
    if (!best || bd > 30) return null;
    const dx = P.x - best.x, dz = P.z - best.z, l = Math.hypot(dx, dz) || 1;
    for (const f of [0.25, 0.4, 0.55]) {
      const x = best.x + (dx / l) * best.radius * f, z = best.z + (dz / l) * best.radius * f;
      if (valid(x, z, 2.2, 2.6)) return { x, z, ax: P.x, az: P.z };
    }
    return null;
  }
}
