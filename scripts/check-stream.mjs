import { buildTerrain } from '../src/trails/atlantic-forest/terrain.js';
const t = buildTerrain();
const p = t.water.bodies[0].polyline;
let bad = 0, minClear = 1e9, N = 200, maxStep = 0;
for (let k = 0; k < N; k++) {
  const i = Math.floor(k * (p.count - 1) / (N - 1));
  const x = p.x[i], z = p.z[i], y = p.y[i];
  const dx = (p.x[Math.min(p.count-1,i+1)] - p.x[Math.max(0,i-1)]), dz = (p.z[Math.min(p.count-1,i+1)] - p.z[Math.max(0,i-1)]);
  const l = Math.hypot(dx, dz); const nx = -dz / l, nz = dx / l;
  for (const s of [-1, 1]) for (const off of [t.water.bodies[0].width / 2 + 0.2, t.water.bodies[0].width / 2 + 0.8]) {
    const h = t.groundAt(x + nx * s * off, z + nz * s * off);
    const c = h - y; minClear = Math.min(minClear, c); if (c < 0.25) bad++;
  }
  if (!t.groundAt) throw 1;
}
let xs = []; for (let i = 0; i < p.count; i += 10) xs.push(p.x[i].toFixed(1) + ',' + p.z[i].toFixed(0) + ',' + p.y[i].toFixed(1));
console.log('bad', bad, 'minClear', minClear.toFixed(2), 'width', t.water.bodies[0].width, 'cross', !!t.crossing);
console.log(xs.join(' | '));
