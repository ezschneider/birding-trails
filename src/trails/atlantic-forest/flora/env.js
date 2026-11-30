import { QUALITY_DISTANCE_SCALE } from '../../../engine/flora-kit/index.js';
import { resolveSpots } from '../../../engine/atmosphere/spots.js';
import { CLEARINGS } from '../atmosphere.js';
import viewpoints from '../viewpoints.js';
import { createLeafAtlas } from '../../../engine/flora-kit/index.js';
import { tileRect } from '../../../engine/flora-kit/leaf-atlas.js';
import { createZones } from '../../../engine/terrain/zones.js';
import { smooth, setActiveZones } from './common.js';

/**
 * The cluster tiles are drawn with leaves overhanging the tile border, which leaves hard rectangular edges on every
 * crown card. Multiplies their alpha by an irregular rounded mask so each card ends in a soft, leafy outline.
 * @param {{texture: import('three').DataTexture, size: number}} atlas
 */
function roundClusterTiles(atlas) {
  const tex = atlas.texture, data = tex.image?.data, size = atlas.size;
  if (!data) return;
  const T = size / 4;
  const names = ['cluster0', 'cluster1', 'cluster2', 'clusterFine'];
  names.forEach((name, n) => {
    const r = tileRect(name);
    const x0 = Math.round((r.u0 + r.u1 - 0.25) / 2 * size), y0 = Math.round((r.v0 + r.v1 - 0.25) / 2 * size);
    const ph = n * 1.7;
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) {
        const dx = (x + 0.5) / T - 0.5, dy = (y + 0.5) / T - 0.5, a = Math.atan2(dy, dx);
        const edge = 0.385 + 0.035 * Math.sin(a * 3 + ph) + 0.02 * Math.sin(a * 7 + ph * 2);
        const m = 1 - smooth(edge - 0.1, edge, Math.hypot(dx, dy));
        const i = ((y0 + y) * size + x0 + x) * 4 + 3;
        data[i] = Math.round(data[i] * m);
      }
    }
  });
  tex.needsUpdate = true;
}

/** Density multiplier per quality level. */
const DENSITY = { high: 1, medium: 0.72, low: 0.5 };

/**
 * Shared placement context for every species: terrain samplers, exclusion zones (trail, stream,
 * bridge, viewpoints), clearings and quality scaling.
 * @param {{quality?: 'high'|'medium'|'low'}} ctx
 * @param {object} terrain
 */
export function createEnv(ctx, terrain) {
  const quality = ctx?.quality ?? 'high';
  const groundAt = terrain.groundAt ?? terrain.heightAt;
  const trail = terrain.trail;
  const streamD = (x, z) => terrain.water.streamDistance(x, z);

  // Far distance to the trail (the exact query only covers the corridor).
  const len = trail.length;
  const nPts = Math.max(2, Math.ceil(len / 2));
  const pts = new Float32Array(nPts * 2);
  for (let i = 0; i < nPts; i++) {
    const p = terrain.trailCurve.getPointAt(i / (nPts - 1));
    pts[i * 2] = p.x; pts[i * 2 + 1] = p.z;
  }
  const trailD = (x, z) => {
    const d = trail.distanceToTrail(x, z);
    if (d !== Infinity) return d;
    let m = Infinity;
    for (let i = 0; i < nPts; i++) {
      const dx = pts[i * 2] - x, dz = pts[i * 2 + 1] - z;
      const q = dx * dx + dz * dz;
      if (q < m) m = q;
    }
    return Math.sqrt(m);
  };

  // Detail zones: near 0-15 m (full detail), mid 15-40 m (reduced density, far geometry), far (backdrop only).
  const zones = createZones(trail);
  setActiveZones(zones);
  // Placement bounds: the trail's bounding box plus the mid zone (everything else is backdrop).
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < nPts; i++) {
    minX = Math.min(minX, pts[i * 2]); maxX = Math.max(maxX, pts[i * 2]);
    minZ = Math.min(minZ, pts[i * 2 + 1]); maxZ = Math.max(maxZ, pts[i * 2 + 1]);
  }
  const tb = terrain.bounds, pad = zones.midMax + 3;
  const bounds = {
    minX: Math.max(tb.minX, minX - pad), maxX: Math.min(tb.maxX, maxX + pad),
    minZ: Math.max(tb.minZ, minZ - pad), maxZ: Math.min(tb.maxZ, maxZ + pad),
  };
  /** Counts written for the whole terrain are scaled by this to keep the same candidate density. */
  const areaK = ((bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ)) / ((tb.maxX - tb.minX) * (tb.maxZ - tb.minZ));

  const clearings = resolveSpots(CLEARINGS, terrain);
  /** 0 at the centre of a clearing, 1 outside (smooth). */
  const closedness = (x, z) => {
    let c = 1;
    for (let i = 0; i < clearings.length; i++) {
      const s = clearings[i];
      const d = Math.hypot(x - s.x, z - s.z);
      c = Math.min(c, smooth(s.radius * 0.9, s.radius * 2.0, d));
    }
    return c;
  };

  const deck = terrain.crossing?.deck;
  const bridgeD = (x, z) => (deck ? Math.hypot(x - deck.x, z - deck.z) : Infinity);

  const views = viewpoints.map((p) => p.position);
  // Extra clear radius per viewpoint: raised cameras (3-5 m) and the rim overview need open space around them.
  const viewPad = viewpoints.map((p, i) => (i === 5 ? 52 : p.position.y > 3 ? 2.5 : 1.5));
  /** Distance to the closest viewpoint camera position. */
  // Photo stations are planned before the flora: plants keep clear of their frame, post and sight line.
  const discs = ctx?.stationClearance ?? [];
  const stationD = (x, z) => {
    let m = Infinity;
    for (let i = 0; i < discs.length; i++) m = Math.min(m, Math.hypot(x - discs[i].x, z - discs[i].z) - discs[i].radius);
    return m;
  };
  const viewD = (x, z) => {
    let m = stationD(x, z) + 3.2; // < 3.2 inside a station disc (viewD guards most species)
    for (let i = 0; i < views.length; i++) m = Math.min(m, Math.hypot(x - views[i].x, z - views[i].z) - viewPad[i]);
    return m;
  };

  const blocked = (x, z, trailClear, streamClear = 2.2) =>
    trailD(x, z) < trailClear || streamD(x, z) < streamClear || bridgeD(x, z) < 3.5 || stationD(x, z) < 0;

  const atlas = createLeafAtlas({ quality });
  roundClusterTiles(atlas);

  return {
    quality, atlas,
    k: DENSITY[quality] ?? 1,
    distScale: QUALITY_DISTANCE_SCALE[quality] ?? 1,
    terrain, groundAt, bounds, areaK, zones, clearings,
    trailD, streamD, closedness, bridgeD, viewD,
    /** 1 on the stream banks (2-7 m from the water), fading to 0 by 14 m. */
    riparian: (x, z) => {
      const d = streamD(x, z);
      return d === Infinity ? 0 : 1 - smooth(6, 14, d);
    },
    /**
     * Guaranteed specimen spots in front of viewpoint `view` (0-4): n points 4-16 m ahead, 1.6-6 m off the
     * line of sight, outside the trail corridor and water.
     * @param {() => number} rng
     */
    focus(view, n, rng, trailClear = 2.2, waterClear = 2.6) {
      const p = views[view], t = viewpoints[view].target;
      let dx = t.x - p.x, dz = t.z - p.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const out = [];
      for (let k = 0; k < 60 && out.length < n; k++) {
        const d = 4 + rng() * 12, lat = (rng() < 0.5 ? -1 : 1) * (1.6 + rng() * 4.4);
        const x = p.x + dx * d - dz * lat, z = p.z + dz * d + dx * lat;
        if (blocked(x, z, trailClear, waterClear)) continue;
        out.push({ x, z });
      }
      return out;
    },
    /** True where a woody plant cannot stand: water, trail corridor, bridge. */
    blocked,
  };
}
