/**
 * Coarse polyline of a trail (default every 1.5 m) with an unbounded nearest-point query, unlike
 * `trail.distanceToTrail` which only covers the carved corridor. Queries write into a shared result object.
 * @param {{sampleTrail: (t:number) => {position:{x:number,z:number}}, length: number}} trail
 * @param {number} [spacing]
 */
export function createTrailSamples(trail, spacing = 1.5) {
  const n = Math.max(2, Math.ceil(trail.length / spacing) + 1);
  const xs = new Float32Array(n), zs = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = trail.sampleTrail(i / (n - 1)).position;
    xs[i] = p.x; zs[i] = p.z;
  }
  const res = { dist: Infinity, u: 0, x: 0, z: 0 };
  return {
    count: n,
    /** Nearest point on the trail: res.dist (m), res.u (0..1 along it), res.x / res.z (the point). */
    nearest(px, pz) {
      let best = Infinity;
      for (let i = 0; i < n - 1; i++) {
        const ax = xs[i], az = zs[i], dx = xs[i + 1] - ax, dz = zs[i + 1] - az;
        const l2 = dx * dx + dz * dz;
        let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - (ax + dx * t), ez = pz - (az + dz * t), d2 = ex * ex + ez * ez;
        if (d2 < best) { best = d2; res.u = (i + t) / (n - 1); res.x = ax + dx * t; res.z = az + dz * t; }
      }
      res.dist = Math.sqrt(best);
      return res;
    },
  };
}
