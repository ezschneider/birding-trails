/**
 * Spatial index over a 3D polyline (x, y, z arrays) for fast nearest-point queries in the XZ plane.
 * Query results are written to fields of the returned object, so queries never allocate.
 */

/**
 * @typedef {{x: Float32Array, y: Float32Array, z: Float32Array, count: number, length: number}} Polyline
 */

/**
 * Packs points into a Polyline.
 * @param {{x:number,y:number,z:number}[]} pts
 * @returns {Polyline}
 */
export function makePolyline(pts) {
  const count = pts.length;
  const x = new Float32Array(count), y = new Float32Array(count), z = new Float32Array(count);
  let length = 0;
  for (let i = 0; i < count; i++) {
    x[i] = pts[i].x; y[i] = pts[i].y; z[i] = pts[i].z;
    if (i > 0) length += Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  }
  return { x, y, z, count, length };
}

/**
 * Builds a grid index. `query(x, z)` returns the distance to the nearest segment (Infinity when farther
 * than `range`) and fills `dist`, `y` (interpolated height), `u` (0..1 arc-length position), `seg`.
 * @param {Polyline} poly
 * @param {number} range maximum search distance in metres
 * @param {number} [cellSize=8]
 */
export function createPolylineIndex(poly, range, cellSize = 8) {
  const { x, y, z, count } = poly;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    minX = Math.min(minX, x[i]); maxX = Math.max(maxX, x[i]);
    minZ = Math.min(minZ, z[i]); maxZ = Math.max(maxZ, z[i]);
  }
  minX -= range; minZ -= range; maxX += range; maxZ += range;
  const cols = Math.ceil((maxX - minX) / cellSize) + 1;
  const rows = Math.ceil((maxZ - minZ) / cellSize) + 1;
  /** @type {number[][]} */
  const cells = new Array(cols * rows);
  for (let i = 0; i < cells.length; i++) cells[i] = [];

  const cum = new Float32Array(count);
  for (let i = 1; i < count; i++) cum[i] = cum[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  const total = cum[count - 1] || 1;

  for (let s = 0; s < count - 1; s++) {
    const c0 = Math.max(0, Math.floor((Math.min(x[s], x[s + 1]) - range - minX) / cellSize));
    const c1 = Math.min(cols - 1, Math.floor((Math.max(x[s], x[s + 1]) + range - minX) / cellSize));
    const r0 = Math.max(0, Math.floor((Math.min(z[s], z[s + 1]) - range - minZ) / cellSize));
    const r1 = Math.min(rows - 1, Math.floor((Math.max(z[s], z[s + 1]) + range - minZ) / cellSize));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells[r * cols + c].push(s);
  }

  const index = {
    dist: Infinity, y: 0, u: 0, seg: -1, range,
    /**
     * @param {number} px
     * @param {number} pz
     * @returns {number} distance to the polyline, or Infinity beyond `range`
     */
    query(px, pz) {
      index.dist = Infinity; index.seg = -1;
      const c = Math.floor((px - minX) / cellSize), r = Math.floor((pz - minZ) / cellSize);
      if (c < 0 || r < 0 || c >= cols || r >= rows) return Infinity;
      const list = cells[r * cols + c];
      let best = range * range;
      for (let k = 0; k < list.length; k++) {
        const s = list[k];
        const ax = x[s], az = z[s];
        const dx = x[s + 1] - ax, dz = z[s + 1] - az;
        const l2 = dx * dx + dz * dz;
        let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - (ax + dx * t), ez = pz - (az + dz * t);
        const d2 = ex * ex + ez * ez;
        if (d2 < best) {
          best = d2; index.seg = s;
          index.y = y[s] + (y[s + 1] - y[s]) * t;
          index.u = (cum[s] + (cum[s + 1] - cum[s]) * t) / total;
        }
      }
      if (index.seg >= 0) index.dist = Math.sqrt(best);
      return index.dist;
    },
  };
  return index;
}

/**
 * @param {number} a
 * @param {number} b
 * @param {number} v
 * @returns {number} smoothstep of v between a and b
 */
export function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Moving-average smoothing of an array in place.
 * @param {Float32Array|number[]} arr
 * @param {number} count
 * @param {number} radius samples on each side
 */
export function smoothInPlace(arr, count, radius) {
  const src = Float32Array.from(arr);
  for (let i = 0; i < count; i++) {
    let sum = 0, n = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j >= 0 && j < count) { sum += src[j]; n++; }
    }
    arr[i] = sum / n;
  }
}
