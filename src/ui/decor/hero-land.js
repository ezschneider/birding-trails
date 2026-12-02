import { mulberry32 } from './branches.js';

/**
 * The hero's painted landscape, laid out after the owner's reference illustration: misty ridges with umbrella trees low
 * behind the sketch, a river with a curving shore, low boulders and a short waterfall, a domed islet with the deer,
 * low rocks for the marmoset, the teiú and the frog, a pale slope with the coati, arching banana plants at both edges
 * and grass blades along the bottom. Soft flat colours under thin dark lines; the far layers have no outline.
 * Positions are fractions of the hero (the reference's proportions), clamped to stay clear of the type and of the
 * owner's figure (painted opaque on top). Also builds the two hero boughs (tapered, single leaves, heliconia).
 */
const f = (n) => n.toFixed(1);
const smoothD = (pts, close = false) => {
  const P = close ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : pts;
  const s = close ? 1 : 0, e = close ? P.length - 2 : P.length - 1;
  let d = `M${f(P[s][0])} ${f(P[s][1])}`;
  for (let i = s; i < e; i++) {
    const p0 = P[i - 1] ?? P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] ?? p2;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return close ? d + 'Z' : d;
};

/** Points along a Catmull-Rom curve through pts (n samples), for tapered shapes. */
function sampleCurve(pts, n) {
  const out = [];
  for (let k = 0; k <= n; k++) {
    const s = (k / n) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(s)), t = s - i;
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const t2 = t * t, t3 = t2 * t;
    out.push([0, 1].map((c) => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
  }
  return out;
}

/** A shape of width w(t) around a centre line (tapered bough, arching banana leaf). Returns [outline, centre]. */
function ribbon(c, wAt) {
  const L = [], R = [];
  c.forEach((p, i) => {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const w = wAt(i / (c.length - 1));
    L.push([p[0] + nx * w, p[1] + ny * w]);
    R.push([p[0] - nx * w, p[1] - ny * w]);
  });
  const pts = [...L, ...R.reverse()];
  return `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
}

/** A ridge rising out of the ground from x0 (eased over `ramp` px) to a soft crest near `top`, closed at `floor`. */
function ridge(x0, x1, base, top, amp, rnd, ramp, floor, step = 44) {
  const ph = rnd() * 6, pts = [];
  for (let x = x0; x <= x1 + step; x += step) {
    const t = Math.min(1, (Math.min(x, x1) - x0) / ramp), e = t * t * (3 - 2 * t);
    pts.push([Math.min(x, x1), base - (base - top) * e + (Math.sin(x * 0.006 + ph) + 0.4 * Math.sin(x * 0.017 + ph * 2)) * amp * e]);
  }
  return `${smoothD(pts)}V${f(floor + 4)}H${f(x0)}Z`;
}

/** Lance leaf from (x, y) at angle a (deg), length L, half-width w: blade, midrib and side veins inside the blade. */
function leaf(x, y, a, L, w, cls) {
  const r = a * Math.PI / 180, ux = Math.cos(r), uy = Math.sin(r), nx = -uy, ny = ux;
  const p = (t, s) => [x + ux * L * t + nx * w * s, y + uy * L * t + ny * w * s];
  const [a1, a2, b1, b2] = [p(0.22, 1.2), p(0.78, 0.95), p(0.78, -0.95), p(0.22, -1.2)], tip = p(1, 0);
  const d = `M${f(x)} ${f(y)}C${f(a1[0])} ${f(a1[1])} ${f(a2[0])} ${f(a2[1])} ${f(tip[0])} ${f(tip[1])}C${f(b1[0])} ${f(b1[1])} ${f(b2[0])} ${f(b2[1])} ${f(x)} ${f(y)}Z`;
  // Blade half-width along the leaf (sine-like), so veins stay inside it.
  const prof = (t) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.75) * 0.82;
  let v = `M${f(x)} ${f(y)}L${f(tip[0])} ${f(tip[1])}`;
  for (let t = 0.2; t < 0.82; t += 0.15) {
    const [mx, my] = p(t, 0);
    for (const s of [1, -1]) { const [ex, ey] = p(t + 0.08, s * prof(t + 0.08) * 0.8); v += `M${f(mx)} ${f(my)}L${f(ex)} ${f(ey)}`; }
  }
  return `<path class="${cls}" d="${d}"/><path class="hl-vein" d="${v}"/>`;
}

/**
 * An arching banana leaf, about 4:1: rises from (x, y) at angle a (deg) and droops toward its tip; midrib, and a
 * few tears from the edge toward the midrib.
 */
function strap(x, y, a, L, droop, cls, rnd) {
  const r = a * Math.PI / 180, ux = Math.cos(r), uy = Math.sin(r);
  const p1 = [x + ux * L * 0.55, y + uy * L * 0.55], p2 = [x + ux * L * 0.95, y + uy * L * 0.95 + droop * L];
  const c = [];
  for (let k = 0; k <= 16; k++) { const t = k / 16, m = 1 - t; c.push([m * m * x + 2 * m * t * p1[0] + t * t * p2[0], m * m * y + 2 * m * t * p1[1] + t * t * p2[1]]); }
  const W = L * 0.12;
  const blade = ribbon(c, (t) => W * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)), 0.7));
  let tears = '';
  for (const t of [0.38, 0.6, 0.78]) {
    const i = Math.round(t * 16), [px, py] = c[i], [qx, qy] = c[Math.min(16, i + 1)];
    const dx = qx - px, dy = qy - py, len = Math.hypot(dx, dy) || 1, s = rnd() < 0.5 ? 1 : -1;
    const w = W * Math.pow(Math.sin(Math.PI * (0.08 + t * 0.95)), 0.7);
    tears += `M${f(px - dy / len * w * s)} ${f(py + dx / len * w * s)}L${f(px + dx * 0.6 - dy / len * w * 0.15 * s)} ${f(py + dy * 0.6 + dx / len * w * 0.15 * s)}`;
  }
  return `<path class="${cls}" d="${blade}"/><path class="hl-vein" d="${smoothD(c.filter((_, i) => i % 2 === 0))}${tears}"/>`;
}

/** A banana plant: a short trunk and arching leaves; leaves = [[angle, length, droop], ...]. */
function bananaPlant(x, y, leaves, rnd) {
  return leaves.map(([a, L, droop], i) => {
    const r = a * Math.PI / 180, sx = x + Math.cos(r) * L * 0.12, sy = y + Math.sin(r) * L * 0.12;
    return `<path class="hl-stem" d="M${f(x)} ${f(y)}L${f(sx)} ${f(sy)}"/>${strap(sx, sy, a, L, droop, i % 2 ? 'hl-leaf2' : 'hl-leaf', rnd)}`;
  }).join('');
}

/** Grass in clumps with gaps between them: tapered blades of varied height, in two greens. */
function blades(x0, x1, y, rnd, every, hMax) {
  const d = ['', ''];
  for (let x = x0 + rnd() * every; x < x1; x += every * (1.2 + rnd() * 2.2)) {
    const n = 3 + Math.floor(rnd() * 5), tall = hMax * (0.45 + rnd() * 0.55);
    for (let i = 0; i < n; i++) {
      const bx = x + (i - n / 2) * 3.2 + (rnd() - 0.5) * 2, h = tall * (0.45 + rnd() * 0.55), lean = (i - n / 2) * h * 0.09 + (rnd() - 0.5) * h * 0.3, w = 1.2 + rnd();
      d[rnd() < 0.55 ? 0 : 1] += `M${f(bx - w)} ${f(y)}Q${f(bx + lean * 0.4)} ${f(y - h * 0.6)} ${f(bx + lean)} ${f(y - h)}Q${f(bx + lean * 0.4 + w * 0.6)} ${f(y - h * 0.55)} ${f(bx + w)} ${f(y)}Z`;
    }
  }
  return `<path class="hl-blade" d="${d[0]}"/><path class="hl-blade2" d="${d[1]}"/>`;
}

/** A low boulder (base at y, height capped at half its width) with a shadowed side and a crack. */
function rock(x, y, w, h0, rnd) {
  const h = Math.min(h0, w * 0.55), j = () => (rnd() - 0.5) * 0.1;
  const top = [[x, y], [x + w * (0.04 + j()), y - h * (0.6 + j())], [x + w * (0.22 + j()), y - h * (0.93 + j())], [x + w * (0.5 + j()), y - h], [x + w * (0.78 + j()), y - h * (0.88 + j())], [x + w * (0.96 + j()), y - h * (0.45 + j())], [x + w, y]];
  const d = `${smoothD(top)}Z`;
  const s0 = 0.5 + rnd() * 0.2, s1 = s0 + 0.12 + rnd() * 0.1;
  const shade = `M${f(x + w * s0)} ${f(y)}C${f(x + w * (s0 + 0.06))} ${f(y - h * 0.45)} ${f(x + w * s1)} ${f(y - h * (0.6 + rnd() * 0.2))} ${f(x + w * (s1 - 0.02))} ${f(y - h * 0.86)}C${f(x + w * 0.95)} ${f(y - h * 0.55)} ${f(x + w)} ${f(y - h * 0.25)} ${f(x + w)} ${f(y)}Z`;
  const hi = `M${f(x + w * 0.16)} ${f(y - h * 0.72)}C${f(x + w * 0.26)} ${f(y - h * 0.98)} ${f(x + w * 0.5)} ${f(y - h * 1.02)} ${f(x + w * 0.62)} ${f(y - h * 0.9)}C${f(x + w * 0.48)} ${f(y - h * 0.82)} ${f(x + w * 0.3)} ${f(y - h * 0.8)} ${f(x + w * 0.16)} ${f(y - h * 0.72)}Z`;
  return `<path class="hl-rock" d="${d}"/><path class="hl-rock-hi" d="${hi}"/><path class="hl-rock-shade" d="${shade}"/><path class="hl-rock-line" d="${d}"/><path class="hl-line" d="M${f(x + w * 0.24)} ${f(y - h * 0.6)}q${f(w * 0.1)} ${f(-h * 0.14)} ${f(w * 0.22)} ${f(-h * 0.16)}"/>`;
}

/** A tree: thin trunk lifting the crown (round, or a flat umbrella crown); crown bottoms vary with trunk height. */
function tree(x, base, s, umbrella, cls) {
  const trunk = s * (umbrella ? 0.9 : 0.35), cy = base - trunk;
  let m = `<path class="${cls}-trunk" d="M${f(x)} ${f(base)}L${f(x + 1)} ${f(cy)}${umbrella ? `M${f(x + 1)} ${f(base - trunk * 0.55)}L${f(x - s * 0.3)} ${f(cy)}` : ''}"/>`;
  if (umbrella) {
    m += `<path class="${cls}" d="M${f(x - s * 0.95)} ${f(cy + 2)}C${f(x - s * 0.8)} ${f(cy - s * 0.42)} ${f(x + s * 0.8)} ${f(cy - s * 0.42)} ${f(x + s * 0.95)} ${f(cy + 2)}C${f(x + s * 0.4)} ${f(cy + s * 0.08)} ${f(x - s * 0.4)} ${f(cy + s * 0.08)} ${f(x - s * 0.95)} ${f(cy + 2)}Z"/>`;
  } else {
    m += `<path class="${cls}" d="M${f(x - s * 0.5)} ${f(cy + s * 0.05)}C${f(x - s * 0.72)} ${f(cy - s * 0.6)} ${f(x - s * 0.2)} ${f(cy - s * 1.05)} ${f(x + s * 0.18)} ${f(cy - s * 0.95)}C${f(x + s * 0.7)} ${f(cy - s * 0.8)} ${f(x + s * 0.72)} ${f(cy - s * 0.15)} ${f(x + s * 0.48)} ${f(cy + s * 0.05)}C${f(x + s * 0.2)} ${f(cy + s * 0.15)} ${f(x - s * 0.25)} ${f(cy + s * 0.15)} ${f(x - s * 0.5)} ${f(cy + s * 0.05)}Z"/>`;
  }
  return m;
}

/** Araucária: straight trunk, tiers of upturned branches with a flat top. */
function araucaria(x, base, s, cls) {
  let m = `<path class="${cls}-trunk" d="M${f(x)} ${f(base)}L${f(x)} ${f(base - s * 1.9)}"/>`;
  for (let i = 0; i < 3; i++) {
    const y = base - s * (1.25 + i * 0.28), w = s * (0.75 - i * 0.12);
    m += `<path class="${cls}" d="M${f(x - w)} ${f(y + 2)}C${f(x - w * 0.6)} ${f(y - s * 0.22)} ${f(x + w * 0.6)} ${f(y - s * 0.22)} ${f(x + w)} ${f(y + 2)}C${f(x + w * 0.3)} ${f(y - s * 0.04)} ${f(x - w * 0.3)} ${f(y - s * 0.04)} ${f(x - w)} ${f(y + 2)}Z"/>`;
  }
  return m;
}

/** Palm: a curved trunk with drooping fronds. */
function palm(x, base, s, cls) {
  const tx = x + s * 0.15, ty = base - s * 1.6;
  let m = `<path class="${cls}-trunk" d="M${f(x)} ${f(base)}Q${f(x - s * 0.1)} ${f(base - s * 0.8)} ${f(tx)} ${f(ty)}"/>`;
  for (const a of [-160, -125, -90, -55, -20]) {
    const r = a * Math.PI / 180, ex = tx + Math.cos(r) * s * 0.7, ey = ty + Math.sin(r) * s * 0.35 + s * 0.25;
    m += `<path class="${cls}" d="M${f(tx)} ${f(ty)}Q${f((tx + ex) / 2)} ${f(ty - s * 0.25)} ${f(ex)} ${f(ey)}Q${f((tx + ex) / 2)} ${f(ty - s * 0.08)} ${f(tx)} ${f(ty)}Z"/>`;
  }
  return m;
}

function forest(x0, x1, base, size, rnd, cls, uChance) {
  let m = '';
  for (let x = x0; x < x1; x += size * (0.5 + rnd() * 1.8)) {
    const s = size * (0.45 + rnd() * 1.25), b = base + (rnd() - 0.5) * size * 0.35, r = rnd();
    m += r < 0.07 ? araucaria(x, b, s * 0.8, cls) : r < 0.12 ? palm(x, b, s * 0.8, cls) : tree(x, b, s, rnd() < uChance, cls);
  }
  return m;
}

/**
 * Size unit for the hero's animals and birds: px per reference px (the reference hero is 1981 x 794). On narrower
 * screens the width limits it, so the cast does not crowd the type and the figure.
 * @param {number} W @param {number} H
 */
export function heroUnit(W, H, s = 0) { return Math.min(H / 794, (W / 1981) * 1.25, s ? s / 1.48 : Infinity); }

/**
 * Horizontal stage for the hero: maps a reference x fraction to hero px so the scene keeps its place relative to the
 * layout on any screen. The reference's text column starts at 15.9 % and the sketch (lens tip) at 56.3 %; between
 * those anchors (0, text left, sketch left, W) positions are interpolated linearly. `D` converts reference widths.
 * @param {number} W @param {number} tl text column left @param {number} artL sketch drawn-box left
 */
export function heroStage(W, tl, artL) {
  const a = 0.159, b = 0.563;
  const X = (p) => (p <= a ? (p / a) * tl : p <= b ? tl + ((p - a) / (b - a)) * (artL - tl) : artL + ((p - b) / (1 - b)) * (W - artL));
  const D = (p) => p * Math.min(W, (artL - tl) / (b - a));
  return { X, D };
}

/**
 * @param {{W: number, H: number, text: {l: number, r: number, t: number, b: number, btnR: number}, art: {l: number, t: number, s: number}, mobile: boolean}} o
 * @returns {{markup: string, cast: {k: string, x: number, y: number, h: number, kind: string, d: number, range?: number}[]}}
 */
export function heroLand({ W, H, text, art, mobile }) {
  const rnd = mulberry32(5151);
  const out = [], cast = [];
  if (mobile) {
    // Phones: a grassy ground under the sketch (it has a flat bottom edge), and below the buttons a strip of river
    // with one duck and the frog on a rock, banana plants in both corners.
    const gy = art.t + 429 * art.s;
    out.push(`<path class="hl-ridge-far" d="M-10 ${f(gy - 40)}C${f(W * 0.25)} ${f(gy - 70)} ${f(W * 0.6)} ${f(gy - 52)} ${f(W + 10)} ${f(gy - 78)}V${f(gy + 10)}H-10Z"/>`);
    out.push(`<path class="hl-mound" d="M-10 ${f(gy + 8)}C${f(W * 0.2)} ${f(gy - 14)} ${f(W * 0.55)} ${f(gy - 18)} ${f(W + 10)} ${f(gy - 4)}V${f(gy + 22)}C${f(W * 0.6)} ${f(gy + 30)} ${f(W * 0.3)} ${f(gy + 30)} -10 ${f(gy + 22)}Z"/>`);
    out.push(blades(4, W - 4, gy + 2, rnd, 22, 12));
    out.push(bananaPlant(-6, gy + 18, [[-72, 70, 0.18], [-50, 58, 0.22]], rnd));
    const ry = H - 46;
    if (ry - text.b >= 26) {
      out.push(`<path class="hl-water" d="M${f(W * 0.3)} ${f(ry)}C${f(W * 0.55)} ${f(ry - 8)} ${f(W * 0.8)} ${f(ry - 6)} ${f(W + 10)} ${f(ry - 2)}V${f(H + 4)}H${f(W * 0.24)}C${f(W * 0.26)} ${f(H - 18)} ${f(W * 0.24)} ${f(ry + 8)} ${f(W * 0.3)} ${f(ry)}Z"/>`);
      out.push(`<path class="hl-ripple" d="M${f(W * 0.44)} ${f(ry + 16)}h26M${f(W * 0.6)} ${f(ry + 26)}h20M${f(W * 0.5)} ${f(ry + 34)}h16"/>`);
      out.push(rock(W - 96, H + 2, 66, 30, rnd));
      out.push(bananaPlant(4, H + 8, [[-80, 88, 0.15], [-62, 74, 0.2], [-44, 60, 0.25]], rnd));
      cast.push({ k: 'ananai', x: W * 0.54, y: ry + 20, h: 26, kind: 'swim', d: 1, range: W * 0.06 });
      cast.push({ k: 'perereca', x: W - 64, y: H - 26, h: 20, kind: 'frog', d: -1 });
    }
    return { markup: out.join(''), cast };
  }

  const Y = (p) => p * H;
  const tl = text.l, k = H / 794, u = heroUnit(W, H, art.s), U = (p) => p * 794 * u;
  const { X, D } = heroStage(W, tl, art.l);
  // The owner's elbow (lowest point of the near arm) and the left edge of his shirt at the bottom, from the sketch frame.
  const E = { x: art.l + 125 * art.s, y: art.t + 333 * art.s }, shirtL = art.l + 230 * art.s;
  const teiuW = U(0.25), frogH = U(0.06);
  // The teiú faces right: its head ends about 0.47 of its length right of its feet; keep 1.5 % of width to the elbow.
  const teiuX = Math.min(X(0.57), E.x - 0.015 * W - teiuW * 0.47), teiuY = Math.max(Y(0.88), E.y + U(0.06) + 10);
  const frogX = Math.min(E.x + 0.012 * W, shirtL - frogH * 0.9), frogY = Math.max(Y(0.915), E.y + frogH + 0.02 * W);
  const frogRockH = H + 6 - frogY + U(0.012), frogRockW = Math.max(frogH * 2.7, frogRockH / 0.55);
  // Misty ridges in three layers (no outline), from the right of the buttons, low behind the sketch.
  const r0 = Math.max(X(0.22), text.btnR + 16);
  out.push(`<path class="hl-ridge-far" d="${ridge(r0, W + 20, Y(0.86), Y(0.715), 9, rnd, 280, H)}"/>`);
  out.push(`<g class="hl-mist">${forest(Math.max(X(0.3), r0 + 40), X(0.82), Y(0.79), 30 * k, rnd, 'hl-tree-far', 0.35)}</g>`);
  out.push(`<path class="hl-ridge" d="${ridge(r0 + D(0.04), W + 20, Y(0.87), Y(0.75), 8, rnd, 240, H)}"/>`);
  out.push(`<g class="hl-mist2">${forest(Math.max(X(0.33), r0 + 70), X(0.8), Y(0.83), 34 * k, rnd, 'hl-tree', 0.3)}</g>`);
  out.push(`<path class="hl-ridge-near" d="${ridge(r0 + X(0.1), W + 20, Y(0.9), Y(0.805), 6, rnd, 200, H)}"/>`);
  // River with a curving shore that runs out behind the marmoset's rock on the left and the islet on the right.
  const rt = Y(0.858);
  const shore = [[D(0.03), Y(0.93)], [D(0.07), Y(0.875)], [X(0.14), rt], [X(0.22), rt + 4], [X(0.3), rt - 2], [X(0.38), rt + 3], [X(0.46), rt + 6], [X(0.52), Y(0.9)], [X(0.55), Y(0.97)]];
  out.push(`<path class="hl-water" d="${smoothD(shore)}L${f(X(0.56))} ${f(H + 4)}H${f(D(0.02))}Z"/>`);
  out.push(`<path class="hl-shore" d="${smoothD(shore)}"/>`);
  let rip = '';
  for (let i = 0; i < 12; i++) { const x = D(0.09) + rnd() * D(0.38), y = Y(0.885) + rnd() * Y(0.09); rip += `M${f(x)} ${f(y)}h${f((10 + rnd() * 22) * k)}`; }
  out.push(`<path class="hl-ripple" d="${rip}"/>`);
  // A short waterfall between two low rocks, and flat boulders along the shore.
  const wf0 = X(0.33), wf1 = wf0 + D(0.035), wtop = Y(0.8), wbot = Y(0.872);
  out.push(`<path class="hl-fall" d="M${f(wf0)} ${f(wtop)}C${f(wf0 - 2)} ${f(wtop + 8)} ${f(wf0 - 3)} ${f(wbot - 6)} ${f(wf0 - 5)} ${f(wbot)}H${f(wf1 + 5)}C${f(wf1 + 3)} ${f(wbot - 6)} ${f(wf1 + 2)} ${f(wtop + 8)} ${f(wf1)} ${f(wtop)}Z"/>`);
  let fl = '';
  for (let i = 1; i <= 4; i++) { const fx = wf0 + (wf1 - wf0) * (i / 5); fl += `M${f(fx)} ${f(wtop + 3)}v${f(wbot - wtop - 6)}`; }
  out.push(`<path class="hl-fall-line" d="${fl}"/><ellipse class="hl-foam" cx="${f((wf0 + wf1) / 2)}" cy="${f(wbot + 2)}" rx="${f((wf1 - wf0) * 0.85)}" ry="${f(4 * k)}"/>`);
  out.push(`<path class="hl-ripple" d="M${f(wf0 - 14)} ${f(wbot + 5)}h${f(wf1 - wf0 + 28)}M${f(wf0 - 6)} ${f(wbot + 11)}h${f(wf1 - wf0 + 12)}"/>`);
  out.push(rock(wf0 - D(0.05), wbot + 3, D(0.055), Y(0.05), rnd), rock(wf1 - 4, wbot + 3, D(0.06), Y(0.045), rnd));
  out.push(rock(X(0.17), rt + 10, D(0.05), Y(0.03), rnd), rock(X(0.27), rt + 12, D(0.035), Y(0.022), rnd));
  // Islet: a low dome; the deer stands on it, a small rock at its front.
  // The islet runs from the river to just short of the elbow (room for the deer between the type and the strap).
  const i0 = X(0.385), i1 = Math.max(X(0.55), Math.min(E.x - 0.035 * W, X(0.62))), it = Y(0.84);
  out.push(`<path class="hl-islet-low" d="M${f(i0 - 16)} ${f(Y(0.905))}C${f(i0)} ${f(Y(0.875))} ${f(i1 - 20)} ${f(Y(0.87))} ${f(i1 + 18)} ${f(Y(0.9))}Z"/>`);
  out.push(`<path class="hl-islet" d="M${f(i0)} ${f(Y(0.895))}C${f(i0 + (i1 - i0) * 0.12)} ${f(it + 4)} ${f(i0 + (i1 - i0) * 0.3)} ${f(it - 7)} ${f((i0 + i1) / 2)} ${f(it - 8)}C${f(i0 + (i1 - i0) * 0.72)} ${f(it - 7)} ${f(i0 + (i1 - i0) * 0.9)} ${f(it + 2)} ${f(i1)} ${f(Y(0.893))}Z"/>`);
  out.push(blades(i0 + 14, i1 - 14, Y(0.85), rnd, 30 * k, 11 * k));
  out.push(rock(i0 + (i1 - i0) * 0.55, Y(0.918), D(0.045), Y(0.025), rnd));
  // The teiú's and the frog's rocks below the elbow.
  out.push(rock(teiuX - teiuW * 0.65, H + 6, teiuW * 1.4, H - teiuY + U(0.035), rnd));
  out.push(rock(frogX - frogRockW * 0.48, H + 6, frogRockW, frogRockH, rnd));
  // Right edge: tall banana plants behind, then the pale slope the coati walks on, short leaves in front.
  const cy = art.t + 150 * art.s;
  out.push(`<path class="hl-mound" d="M${f(X(0.85))} ${f(cy + 70 * k)}C${f(X(0.875))} ${f(cy + 12)} ${f(X(0.93))} ${f(cy - 2)} ${f(W + 10)} ${f(cy - 12)}V${f(H + 4)}H${f(X(0.85))}Z"/>`);
  out.push(blades(X(0.875), W, cy + 2, rnd, 20 * k, 11 * k));
  out.push(bananaPlant(W - D(0.012), H + 10, [[-93, Y(0.66), 0.06], [-92, Y(0.5), 0.16], [-104, Y(0.44), 0.22], [-118, Y(0.36), 0.28], [-80, Y(0.3), 0.3]], rnd));
  out.push(bananaPlant(W + 4, cy + 80 * k, [[-150, Y(0.17), 0.25], [-128, Y(0.15), 0.2]], rnd));
  // Left edge: arching banana leaves (tips kept left of the type), then the marmoset's rock in front of them.
  const fit = (a, L) => { const c = Math.cos(a * Math.PI / 180), lx0 = Math.min(tl * 0.42, D(0.05)); return c > 0 ? Math.min(L, (tl - 40 - lx0) / Math.max(0.08, c * 0.85)) : L; };
  const lx = Math.min(tl * 0.42, D(0.05));
  out.push(bananaPlant(lx, H + 10, [[-128, Y(0.5), 0.2], [-112, Y(0.58), 0.16], [-97, fit(-97, Y(0.62)), 0.12], [-86, fit(-86, Y(0.5)), 0.18]], rnd));
  // The marmoset's rock: from the edge to just past the text column's start, never a giant on wide screens.
  const mrW = Math.min(tl + D(0.07), D(0.17) + D(0.02));
  out.push(rock(-D(0.02), Y(0.97), mrW, Y(0.17), rnd));
  // Along the bottom: grass blades, and low banana plants in the corners and by the rocks.
  out.push(blades(D(0.04), Math.min(X(0.72), shirtL - 10), H + 2, rnd, 22 * k, 26 * k));
  out.push(bananaPlant(-8, H + 6, [[-40, Y(0.24), 0.25], [-22, Y(0.2), 0.3]], rnd));
  out.push(bananaPlant(X(0.375), H + 8, [[-100, Y(0.15), 0.25], [-70, Y(0.13), 0.3]], rnd));
  if (shirtL - X(0.7) > 50) out.push(bananaPlant(Math.min(X(0.7), shirtL - 40), H + 8, [[-96, Y(0.14), 0.25], [-120, Y(0.12), 0.3]], rnd));

  // The cast, at the reference's places (feet), sized by the hero unit.
  const rockTop = Y(0.97) - Math.min(Y(0.17), mrW * 0.55) * 0.95;
  cast.push({ k: 'mico', x: Math.min(Math.max(D(0.045), tl * 0.42), mrW * 0.45), y: rockTop + 4, h: U(0.14), kind: 'perch', d: 1 });
  cast.push({ k: 'ananai', x: X(0.21), y: Y(0.925), h: U(0.07), kind: 'swim', d: 1, range: D(0.02) });
  cast.push({ k: 'irere', x: X(0.255), y: Y(0.955), h: U(0.068), kind: 'swim', d: 1, range: D(0.015) });
  // Deer: full size, standing right of the text column; only if the islet is too short for that does it shrink to
  // stay below the buttons.
  let deerH = U(0.22);
  const deerL = deerH * (181 / 214) * 0.46, deerR = deerH * (181 / 214) * 0.6;
  const deerMax = Math.min(i1 - deerR * 0.5, E.x - 0.055 * W - deerR); // clear of the camera strap
  const deerX = Math.min(Math.max(Math.min(X(0.455), (i0 + i1) / 2), text.r + deerL + 0.015 * W), deerMax);
  if (deerX - deerL < text.r + 8) deerH = Math.max(U(0.12), Math.min(deerH, it - 4 - (text.b + 0.02 * H)));
  cast.push({ k: 'veado', x: deerX, y: it - 4, h: deerH, kind: 'graze', d: 1 });
  cast.push({ k: 'teiu', x: teiuX, y: teiuY, h: teiuW * 117 / 253, kind: 'bask', d: 1 });
  cast.push({ k: 'perereca', x: frogX, y: frogY, h: frogH, kind: 'frog', d: 1 });
  cast.push({ k: 'quati', x: X(0.935), y: cy - 4, h: U(0.1), kind: 'sniff', d: -1 });
  cast.push({ k: 'tatu', x: Math.max(D(0.06), mrW * 0.62), y: Y(0.985), h: U(0.08), kind: 'sniff', d: 1 });
  return { markup: out.join(''), cast };
}

/** Orange heliconia: bracts hanging alternately from an upright stem (x0, y0) -> (x1, y1). */
function heliconia(x0, y0, x1, y1, size, n) {
  let m = `<path class="hb-hstem" d="M${f(x0)} ${f(y0)}Q${f(x0 - 4)} ${f((y0 + y1) / 2)} ${f(x1)} ${f(y1)}"/>`;
  for (let i = 0; i < n; i++) {
    const t = 0.35 + (i / Math.max(1, n - 1)) * 0.62, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, s = i % 2 ? 1 : -1;
    const L = size * (1 - t * 0.35), w = size * 0.26;
    const ex = x + s * L, ey = y - L * 0.32;
    m += `<path class="hb-flower" d="M${f(x)} ${f(y + w * 0.5)}Q${f(x + s * L * 0.75)} ${f(y + w * 0.9)} ${f(ex)} ${f(ey)}Q${f(x + s * L * 0.45)} ${f(y - w * 0.5)} ${f(x)} ${f(y - w * 0.6)}Z"/>`;
    m += `<path class="hb-flower-tip" d="M${f(x + s * L * 0.3)} ${f(y + w * 0.35)}Q${f(x + s * L * 0.7)} ${f(y + w * 0.5)} ${f(ex - s * 2)} ${f(ey + 3)}"/>`;
  }
  return m;
}

/** A thin side twig from (x, y) toward angle a ending in a curled tendril. */
function tendril(x, y, a, L, dir) {
  const r = a * Math.PI / 180, ex = x + Math.cos(r) * L, ey = y + Math.sin(r) * L, c = L * 0.16;
  return `<path class="hb-twig" d="M${f(x)} ${f(y)}Q${f(x + Math.cos(r) * L * 0.5 + 4)} ${f(y + Math.sin(r) * L * 0.5 - 6)} ${f(ex)} ${f(ey)}c${f(dir * c)} ${f(-c * 0.4)} ${f(dir * c * 1.1)} ${f(c * 0.9)} ${f(dir * c * 0.3)} ${f(c)}c${f(-dir * c * 0.4)} 0 ${f(-dir * c * 0.5)} ${f(-c * 0.5)} ${f(-dir * c * 0.1)} ${f(-c * 0.55)}"/>`;
}

/**
 * The two desktop hero boughs: a thick tapered bough from the left edge, rising then sagging to the toucan's perch,
 * and a slender green-brown limb sweeping down from the saíra's perch to the right edge, with an upright heliconia
 * the hummingbird visits. Single lance leaves on short stalks, alternating; a few curled tendrils. `main` is the
 * centre line to measure along (base -> tip).
 * @returns {{id: string, markup: string, main: string, base: [number, number], tip: [number, number]}[]}
 */
export function heroBoughs({ W, H, text, art }) {
  const rnd = mulberry32(777), k = H / 794, u = heroUnit(W, H, art.s);
  const { X } = heroStage(W, text.l, art.l), Y = (p) => p * H;
  const lPts = [[-14, Y(0.172)], [X(0.05), Y(0.13)], [X(0.12), Y(0.1)], [X(0.25), Y(0.088)], [X(0.36), Y(0.094)], [X(0.47), Y(0.108)], [X(0.492), Y(0.116)]];
  // The right limb grows out of the tall banana leaf at the edge.
  const rPts = [[W - 2, Y(0.4)], [X(0.95), Y(0.335)], [X(0.915), Y(0.3)], [X(0.865), Y(0.25)], [X(0.8), Y(0.16)], [X(0.71), Y(0.085)]];
  const lc = sampleCurve(lPts, 60), rc = sampleCurve(rPts, 50);
  const at = (c, t) => c[Math.round(t * (c.length - 1))];
  const tangent = (c, t) => { const i = Math.round(t * (c.length - 1)), a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.2958; };
  // Single leaves on short stalks, alternating above/below, leaning toward the tip, size and angle varied.
  const one = (x, y, a, L) => {
    const r = a * Math.PI / 180, sx = x + Math.cos(r) * L * 0.18, sy = y + Math.sin(r) * L * 0.18;
    return `<path class="hb-petiole" d="M${f(x)} ${f(y)}L${f(sx)} ${f(sy)}"/>${leaf(sx, sy, a, L, L * 0.2, rnd() < 0.5 ? 'hb-leaf' : 'hb-leaf2')}`;
  };
  // Leaves in nodes of 1-3 on short stalks, irregularly spaced, sizes 60-120 %, alternating sides.
  const leaves = (c, n, size, from, to, flip) => {
    let m = '', t = from, side = 1;
    while (t < to) {
      const [x, y] = at(c, t), dirA = tangent(c, t) + (flip ? 180 : 0), count = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < count; j++) m += one(x, y, dirA + side * (40 + j * 28 + rnd() * 20), size * (0.6 + rnd() * 0.6));
      side = -side;
      t += ((to - from) / n) * (0.6 + rnd() * 1.4) * (count > 1 ? 1.3 : 1);
    }
    return m;
  };
  // A fan of leaves at a bough's end.
  const cluster = (x, y, dirA, size) => [-50, -20, 10, 40].map((o) => one(x, y, dirA + o + (rnd() - 0.5) * 16, size * (0.7 + rnd() * 0.5))).join('');
  const wl = 4.2 * k, wr = 2.4 * k;
  const left = ribbon(lc, (t) => wl * (1.6 - t)), right = ribbon(rc, (t) => wr * (1.6 - t));
  // Heliconia: an upright stem out of the right limb.
  const [hx, hy] = at(rc, 0.42);
  const helic = heliconia(hx - 6 * k, hy, hx - 14 * k, Y(0.17), 30 * u, 6);
  return [
    {
      id: 'left', main: smoothD(lPts), base: lPts[0], tip: lPts[lPts.length - 1],
      markup: `${tendril(...at(lc, 0.36), -60, 30 * k, 1)}${tendril(...at(lc, 0.62), -50, 26 * k, -1)}${tendril(...at(lc, 0.85), 60, 22 * k, 1)}<path class="hb-wood" d="${left}"/>${leaves(lc, 30, U(0.042, u), 0.08, 0.9, false)}${cluster(...at(lc, 1), tangent(lc, 0.99), U(0.04, u))}`,
    },
    {
      id: 'right', main: smoothD(rPts), base: rPts[0], tip: rPts[rPts.length - 1],
      markup: `${tendril(...at(rc, 0.5), -150, 24 * k, -1)}${tendril(...at(rc, 0.18), -30, 20 * k, 1)}${helic}<path class="hb-wood hb-green" d="${right}"/>${leaves(rc, 26, U(0.036, u), 0.1, 0.95, true)}`,
    },
  ];
}
const U = (p, u) => p * 794 * u;

/** Where the hummingbird hovers on desktop (beside the heliconia). */
export const HUMMER = { x: 0.935, y: 0.255 };
