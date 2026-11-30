/**
 * Procedural, seeded ink branches for the landing page gutters. Everything works in "side space": `u` is the distance
 * from the outer viewport edge (inward is positive) and `y` the vertical position; `toX` maps it to real SVG x.
 */

/** @param {number} seed @returns {() => number} deterministic random numbers in [0, 1) */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n) => Math.round(n * 10) / 10;

/** Catmull-Rom spline through points, as an SVG path with cubic segments. */
function smooth(pts) {
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += `C${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return d;
}

/**
 * Builds one branch group: a main bough from the outer edge to a tip (the perch), twigs, sub-twigs and leaves.
 * @param {{rnd: () => number, g: number, startY: number, tipY: number, tipU: number, bw: number, twigScale?: number}} o
 *  g: gutter width; tipU: inward distance of the tip; bw: bird width (the area above the tip stays free of twigs)
 * @returns {{main: string, twigs: {d: string, width: number}[], leaves: {u: number, y: number, rot: number, s: number}[], tip: {u: number, y: number}}}
 */
export function growBranch({ rnd, g, startY, tipY, tipU, bw, twigScale = 1, reach = 16, leafScale = 1 }) {
  const maxU = g - reach;
  const clampU = (u) => Math.min(maxU, Math.max(1, u));
  // Main bough: gentle S-curve with hand wobble, flattening toward the tip.
  const N = 8;
  const pts = [];
  const rise = startY - tipY;
  for (let k = 0; k <= N; k++) {
    const t = k / N;
    const wob = (rnd() - 0.5) * 7 * Math.sin(Math.PI * t);
    pts.push({ x: clampU(tipU * Math.pow(t, 0.9) + (k && k < N ? (rnd() - 0.5) * 5 : 0)), y: tipY + rise * Math.pow(1 - t, 1.6) + wob });
  }
  pts[N] = { x: tipU, y: tipY };
  const twigs = [];
  const leaves = [];
  const leafAlong = (p, ang, n, size) => {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      leaves.push({ u: clampU(p.x), y: p.y, rot: ang + side * (40 + rnd() * 35), s: size * leafScale * (0.75 + rnd() * 0.5) });
    }
  };
  let dir = 1;
  for (let k = 2; k < N; k++) {
    const t = k / N;
    const p = pts[k], q = pts[k + 1], prev = pts[k - 1];
    const tang = Math.atan2(q.y - prev.y, q.x - prev.x);
    dir = -dir;
    // Keep the area just above/before the tip free for the bird.
    if (dir < 0 && p.x > tipU - bw * 0.9) dir = 1;
    const ang = tang + dir * (0.6 + rnd() * 0.5);
    const len = (g * 0.7 + 30) * twigScale * (0.5 + rnd() * 0.5) * (1 - t * 0.35);
    const tw = [{ x: p.x, y: p.y }];
    const steps = 3;
    let cx = p.x, cy = p.y, a = ang;
    for (let s = 1; s <= steps; s++) {
      a += (rnd() - 0.5) * 0.5 - dir * 0.12; // slight droop back toward the bough
      cx = clampU(cx + Math.cos(a) * len / steps);
      cy += Math.sin(a) * len / steps;
      tw.push({ x: cx, y: cy });
    }
    twigs.push({ d: smooth(tw), width: 1.3 });
    leafAlong(tw[2], a, 1, 11);
    leafAlong(tw[3], a, 2, 12);
    // A short sub-twig.
    if (rnd() < 0.8) {
      const m = tw[2];
      const sa = a + (rnd() < 0.5 ? 1 : -1) * (0.7 + rnd() * 0.4);
      const e = { x: clampU(m.x + Math.cos(sa) * len * 0.35), y: m.y + Math.sin(sa) * len * 0.35 };
      twigs.push({ d: smooth([m, { x: (m.x + e.x) / 2 + (rnd() - 0.5) * 3, y: (m.y + e.y) / 2 + (rnd() - 0.5) * 3 }, e]), width: 0.9 });
      leafAlong(e, sa, 2, 10);
    }
    leafAlong(p, tang, 1, 10);
  }
  leafAlong(pts[N - 1], Math.atan2(tipY - pts[N - 2].y, tipU - pts[N - 2].x), 1, 10);
  return { main: smooth(pts), twigs, leaves, tip: { u: tipU, y: tipY } };
}
