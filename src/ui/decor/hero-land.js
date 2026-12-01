import { mulberry32 } from './branches.js';

/**
 * The hero's painted landscape, laid out after the owner's reference illustration: misty ridges and a tree line low
 * behind the sketch, a pale river with a small waterfall and two ducks, a flat grassy islet with the deer, warm rocks
 * for the marmoset, the teiú and the frog, a pale mound with the coati, banana leaves framing both edges and broad
 * leaves along the bottom. Soft flat colours under thin olive-brown lines; the far layers have no outline. Positions
 * are fractions of the hero (the reference's proportions), clamped to stay clear of the type and of the owner's figure
 * (painted opaque on top). Also builds the two hero boughs (thick, paired leaves, tubular flowers).
 */
const f = (n) => n.toFixed(1);
const smoothD = (pts) => {
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
};

/** A ridge rising out of the ground from x0 (eased over `ramp` px) to a wavy crest near `top`, closed at `floor`. */
function ridge(x0, x1, base, top, amp, rnd, ramp, floor, step = 36) {
  const ph = rnd() * 6, pts = [];
  for (let x = x0; x <= x1 + step; x += step) {
    const t = Math.min(1, (Math.min(x, x1) - x0) / ramp), e = t * t * (3 - 2 * t);
    pts.push([Math.min(x, x1), base - (base - top) * e + (Math.sin(x * 0.009 + ph) + 0.5 * Math.sin(x * 0.023 + ph * 2)) * amp * e]);
  }
  return `${smoothD(pts)}V${f(floor + 4)}H${f(x0)}Z`;
}

/** A broad leaf from (x, y) at angle a (deg), length L, half-width w: blade + midrib + side veins. */
function leaf(x, y, a, L, w, cls) {
  const r = a * Math.PI / 180, ux = Math.cos(r), uy = Math.sin(r), nx = -uy, ny = ux;
  const p = (t, s) => [x + ux * L * t + nx * w * s, y + uy * L * t + ny * w * s];
  const [a1, a2, b1, b2] = [p(0.22, 1.2), p(0.78, 0.95), p(0.78, -0.95), p(0.22, -1.2)], tip = p(1, 0);
  const d = `M${f(x)} ${f(y)}C${f(a1[0])} ${f(a1[1])} ${f(a2[0])} ${f(a2[1])} ${f(tip[0])} ${f(tip[1])}C${f(b1[0])} ${f(b1[1])} ${f(b2[0])} ${f(b2[1])} ${f(x)} ${f(y)}Z`;
  let v = `M${f(x)} ${f(y)}L${f(tip[0])} ${f(tip[1])}`;
  for (let t = 0.16; t < 0.86; t += 0.1) {
    const [mx, my] = p(t, 0);
    for (const s of [0.85, -0.85]) { const [ex, ey] = p(t + 0.07, s); v += `M${f(mx)} ${f(my)}L${f(ex)} ${f(ey)}`; }
  }
  return `<path class="${cls}" d="${d}"/><path class="hl-vein" d="${v}"/>`;
}

/** Banana leaves rising from a base point: angles (deg), lengths (px); light and dark alternate. */
function bananas(x, y, angles, lengths, wf = 0.17) {
  return angles.map((a, i) => {
    const L = lengths[i], r = a * Math.PI / 180, sx = x + Math.cos(r) * L * 0.16, sy = y + Math.sin(r) * L * 0.16;
    return `<path class="hl-stem" d="M${f(x)} ${f(y)}L${f(sx)} ${f(sy)}"/>${leaf(sx, sy, a, L, L * wf, i % 2 ? 'hl-leaf2' : 'hl-leaf')}`;
  }).join('');
}

function grass(x0, x1, y, rnd, every, hMax) {
  let d = '';
  for (let x = x0 + rnd() * every; x < x1; x += every * (0.5 + rnd())) {
    for (let i = 0; i < 4; i++) { const h = hMax * (0.4 + rnd() * 0.6), l = (rnd() - 0.5) * 12; d += `M${f(x + i * 3)} ${f(y)}q${f(l * 0.3)} ${f(-h * 0.6)} ${f(l)} ${f(-h)}`; }
  }
  return `<path class="hl-grass" d="${d}"/>`;
}

/** An irregular boulder (base at y) with a shadowed side and a highlight crack. */
function rock(x, y, w, h, rnd) {
  const j = () => (rnd() - 0.5) * 0.12;
  const top = [[x, y], [x + w * (0.02 + j()), y - h * (0.55 + j())], [x + w * (0.2 + j()), y - h * (0.92 + j())], [x + w * 0.5, y - h], [x + w * (0.78 + j()), y - h * (0.9 + j())], [x + w * (0.97 + j()), y - h * (0.5 + j())], [x + w, y]];
  const d = `${smoothD(top)}Z`;
  const shade = `M${f(x + w * 0.62)} ${f(y)}C${f(x + w * 0.7)} ${f(y - h * 0.45)} ${f(x + w * 0.82)} ${f(y - h * 0.75)} ${f(x + w * 0.8)} ${f(y - h * 0.9)}C${f(x + w * 0.95)} ${f(y - h * 0.6)} ${f(x + w * 1.0)} ${f(y - h * 0.3)} ${f(x + w)} ${f(y)}Z`;
  return `<path class="hl-rock" d="${d}"/><path class="hl-rock-shade" d="${shade}"/><path class="hl-rock-line" d="${d}"/><path class="hl-line" d="M${f(x + w * 0.25)} ${f(y - h * 0.62)}q${f(w * 0.1)} ${f(-h * 0.16)} ${f(w * 0.24)} ${f(-h * 0.18)}"/>`;
}

/** Misty canopies: clusters of overlapping round crowns plus a few flat acacia crowns. */
function canopies(x0, x1, base, size, rnd, cls) {
  let m = '';
  for (let x = x0; x < x1;) {
    const cluster = 1 + Math.floor(rnd() * 3);
    for (let c = 0; c < cluster; c++) {
      const s = size * (0.6 + rnd() * 1.0), cx = x + c * s * 0.55, by = base + (rnd() - 0.5) * size * 0.2;
      if (rnd() < 0.22) {
        m += `<path class="${cls}-trunk" d="M${f(cx)} ${f(by)}L${f(cx + 2)} ${f(by - s * 0.9)}M${f(cx + 1)} ${f(by - s * 0.6)}L${f(cx - s * 0.25)} ${f(by - s * 0.92)}"/>`;
        m += `<path class="${cls}" d="M${f(cx - s * 0.75)} ${f(by - s * 0.9)}C${f(cx - s * 0.6)} ${f(by - s * 1.22)} ${f(cx + s * 0.6)} ${f(by - s * 1.22)} ${f(cx + s * 0.8)} ${f(by - s * 0.92)}C${f(cx + s * 0.3)} ${f(by - s * 0.84)} ${f(cx - s * 0.3)} ${f(by - s * 0.84)} ${f(cx - s * 0.75)} ${f(by - s * 0.9)}Z"/>`;
      } else {
        m += `<path class="${cls}" d="M${f(cx - s * 0.5)} ${f(by)}C${f(cx - s * 0.7)} ${f(by - s * 0.9)} ${f(cx - s * 0.1)} ${f(by - s * 1.25)} ${f(cx + s * 0.25)} ${f(by - s * 1.05)}C${f(cx + s * 0.75)} ${f(by - s * 0.95)} ${f(cx + s * 0.7)} ${f(by - s * 0.2)} ${f(cx + s * 0.5)} ${f(by)}Z"/>`;
      }
    }
    x += size * (1.2 + rnd() * 1.6);
  }
  return m;
}

/**
 * @param {{W: number, H: number, text: {l: number, r: number, t: number, b: number, btnR: number}, art: {l: number, t: number, s: number}, mobile: boolean}} o
 * @returns {{markup: string, cast: {k: string, x: number, y: number, h: number, kind: string, d: number, range?: number}[]}}
 */
export function heroLand({ W, H, text, art, mobile }) {
  const rnd = mulberry32(5151);
  const out = [], cast = [];
  if (mobile) {
    // Phones: a strip of river below the buttons, one duck, the frog on a rock, banana leaves at both corners.
    const ry = H - 44;
    if (ry - text.b < 26) return { markup: '', cast };
    out.push(`<path class="hl-water" d="M${f(W * 0.3)} ${f(ry)}C${f(W * 0.55)} ${f(ry - 8)} ${f(W * 0.8)} ${f(ry - 6)} ${f(W + 10)} ${f(ry - 2)}V${f(H + 4)}H${f(W * 0.24)}C${f(W * 0.26)} ${f(H - 18)} ${f(W * 0.24)} ${f(ry + 8)} ${f(W * 0.3)} ${f(ry)}Z"/>`);
    out.push(`<path class="hl-ripple" d="M${f(W * 0.46)} ${f(ry + 14)}h28M${f(W * 0.64)} ${f(ry + 24)}h22M${f(W * 0.52)} ${f(ry + 32)}h18"/>`);
    out.push(rock(W - 70, H + 2, 60, 26, rnd));
    out.push(bananas(-6, H + 8, [-78, -62, -48], [90, 76, 60]));
    cast.push({ k: 'ananai', x: W * 0.56, y: ry + 18, h: 26, kind: 'swim', d: 1, range: W * 0.08 });
    cast.push({ k: 'perereca', x: W - 40, y: H - 22, h: 20, kind: 'frog', d: -1 });
    return { markup: out.join(''), cast };
  }

  const X = (p) => p * W, Y = (p) => p * H;
  const tl = text.l, k = H / 794, u = heroUnit(W, H), U = (p) => p * 794 * u;
  // The owner's elbow (lowest point of the near arm) and the left edge of his shirt at the bottom, from the sketch frame.
  const E = { x: art.l + 125 * art.s, y: art.t + 333 * art.s }, shirtL = art.l + 230 * art.s;
  const teiuW = U(0.25), frogH = U(0.06); // the teiú is a tenth of the reference's width
  const teiuX = Math.min(X(0.57), E.x - teiuW * 0.55), teiuY = Math.max(Y(0.88), E.y + U(0.06) + 10);
  const frogX = Math.min(E.x + 0.012 * W, shirtL - frogH * 0.9), frogY = Math.max(Y(0.915), E.y + frogH + 12);
  // Far ridges (no outline), from the right of the buttons, low behind the sketch.
  const r0 = Math.max(X(0.22), text.btnR + 16);
  out.push(`<path class="hl-ridge-far" d="${ridge(r0, W + 20, Y(0.86), Y(0.72), 7, rnd, 260, H)}"/>`);
  out.push(`<path class="hl-ridge" d="${ridge(r0 + X(0.06), W + 20, Y(0.88), Y(0.765), 8, rnd, 220, H)}"/>`);
  // Misty tree line in two depths (paler behind).
  out.push(`<g class="hl-mist">${canopies(Math.max(X(0.30), r0 + 40), X(0.8), Y(0.79), 26 * k, rnd, 'hl-tree-far')}</g>`);
  out.push(`<g class="hl-mist2">${canopies(Math.max(X(0.33), r0 + 60), X(0.78), Y(0.825), 30 * k, rnd, 'hl-tree')}</g>`);
  // Waterfall between boulders, falling into the river.
  const wf0 = X(0.322), wf1 = X(0.352), wtop = Y(0.79), wbot = Y(0.865);
  out.push(`<path class="hl-fall" d="M${f(wf0)} ${f(wtop)}C${f(wf0 - 3)} ${f(wtop + 20 * k)} ${f(wf0 - 2)} ${f(wbot - 10)} ${f(wf0 - 6)} ${f(wbot)}H${f(wf1 + 6)}C${f(wf1 + 2)} ${f(wbot - 10)} ${f(wf1 + 3)} ${f(wtop + 20 * k)} ${f(wf1)} ${f(wtop)}Z"/>`);
  out.push(`<path class="hl-fall-line" d="M${f(wf0 + 7)} ${f(wtop + 4)}v${f(wbot - wtop - 8)}M${f(wf0 + 16)} ${f(wtop + 2)}v${f(wbot - wtop - 4)}M${f(wf0 + 25)} ${f(wtop + 6)}v${f(wbot - wtop - 12)}"/>`);
  out.push(rock(X(0.288), Y(0.875), X(0.04), Y(0.085), rnd), rock(X(0.348), Y(0.875), X(0.045), Y(0.075), rnd));
  // River: pale, no outline; its near bank is hidden by plants.
  const rv0 = X(0.06), rv1 = X(0.52), rt = Y(0.85);
  out.push(`<path class="hl-water" d="M${f(rv0)} ${f(rt + 10)}C${f(X(0.15))} ${f(rt - 4)} ${f(X(0.3))} ${f(rt + 4)} ${f(X(0.4))} ${f(rt + 2)}C${f(X(0.46))} ${f(rt)} ${f(rv1)} ${f(rt + 8)} ${f(rv1 + 20)} ${f(rt + 30)}V${f(H + 4)}H${f(rv0 - 20)}Z"/>`);
  let rip = '';
  for (let i = 0; i < 11; i++) { const x = X(0.08) + rnd() * X(0.38), y = Y(0.875) + rnd() * Y(0.1); rip += `M${f(x)} ${f(y)}h${f((10 + rnd() * 22) * k)}`; }
  out.push(`<path class="hl-ripple" d="${rip}"/>`);
  // Islet: flat-topped, two greens, a small rock at its front; the deer stands on it.
  const i0 = X(0.38), i1 = Math.min(X(0.525), art.l + 0.07 * W), it = Y(0.825);
  out.push(`<path class="hl-islet-low" d="M${f(i0 - 10)} ${f(Y(0.905))}C${f(i0)} ${f(Y(0.86))} ${f(i1 - 20)} ${f(Y(0.86))} ${f(i1 + 14)} ${f(Y(0.9))}Z"/>`);
  out.push(`<path class="hl-islet" d="M${f(i0)} ${f(Y(0.885))}C${f(i0 + 8)} ${f(it + 8)} ${f(i0 + 30)} ${f(it)} ${f(i0 + 60)} ${f(it - 2)}C${f((i0 + i1) / 2)} ${f(it - 5)} ${f(i1 - 40)} ${f(it - 3)} ${f(i1 - 14)} ${f(it + 4)}C${f(i1 + 2)} ${f(it + 12)} ${f(i1 + 6)} ${f(Y(0.875))} ${f(i1)} ${f(Y(0.885))}Z"/>`);
  out.push(grass(i0 + 20, i1 - 20, it + 2, rnd, 34 * k, 12 * k));
  out.push(rock(i0 + (i1 - i0) * 0.48, Y(0.915), X(0.03), Y(0.04), rnd));
  // Rocks: the marmoset's at the left edge (clear of the type), the teiú's and the frog's below the elbow.
  const mr1 = Math.min(X(0.12), tl - 10);
  out.push(rock(teiuX - teiuW * 0.62, H + 6, teiuW * 1.35, H - teiuY + U(0.035), rnd));
  out.push(rock(frogX - frogH * 1.1, H + 6, frogH * 2.3, H - frogY + U(0.012), rnd));
  // Pale mound behind the backpack where the coati walks; banana leaves at the right edge.
  const cy = art.t + 150 * art.s;
  out.push(`<path class="hl-mound" d="M${f(X(0.86))} ${f(cy + 40 * k)}C${f(X(0.89))} ${f(cy + 4)} ${f(X(0.95))} ${f(cy - 8)} ${f(W + 10)} ${f(cy - 14)}V${f(H + 4)}H${f(X(0.86))}Z"/>`);
  out.push(grass(X(0.885), W, cy - 2, rnd, 26 * k, 10 * k));
  out.push(bananas(W + 8, H + 10, [-100, -112, -124, -136, -95], [0.5, 0.42, 0.36, 0.3, 0.26].map((p) => Y(p))));
  out.push(bananas(W + 6, cy + 70 * k, [-150, -128, -165], [0.2, 0.17, 0.14].map((p) => Y(p))));
  // Left edge: tall banana leaves (tips kept left of the type), broad leaves low in the corner.
  const fit = (a, L) => { const c = Math.cos(a * Math.PI / 180); return c > 0 ? Math.min(L, (tl - 30 - X(0.01)) / Math.max(0.05, c * 0.9)) : L; };
  const la = [-96, -84, -74, -104, -66], ll = [0.45, 0.4, 0.34, 0.3, 0.26].map((p, i) => fit(la[i], Y(p)));
  out.push(bananas(X(0.01), H + 10, la, ll));
  out.push(rock(-X(0.02), Y(0.94), mr1 + X(0.02), Y(0.18), rnd));
  out.push(bananas(-10, H + 6, [-34, -20, -48], [0.2, 0.17, 0.22].map((p) => Y(p)), 0.2));
  // Along the bottom: broad leaf tufts and grass between the animals.
  for (const [px, n] of [[0.145, 3], [0.375, 3], [0.465, 2], [0.7, 3]]) {
    const L = Y(0.13), x = X(px);
    out.push(bananas(x, H + 8, Array.from({ length: n }, (_, i) => -90 + (i - (n - 1) / 2) * 34 + (rnd() - 0.5) * 8), Array.from({ length: n }, () => L * (0.7 + rnd() * 0.4)), 0.22));
  }
  out.push(grass(X(0.08), X(0.72), H - 2, rnd, 40 * k, 16 * k));

  // The cast, at the reference's places (feet), sized to the hero height.
  cast.push({ k: 'mico', x: Math.max(X(0.03), mr1 * 0.45), y: Y(0.775), h: U(0.14), kind: 'perch', d: 1 });
  cast.push({ k: 'ananai', x: X(0.21), y: Y(0.925), h: U(0.07), kind: 'swim', d: 1, range: X(0.02) });
  cast.push({ k: 'irere', x: X(0.255), y: Y(0.955), h: U(0.068), kind: 'swim', d: 1, range: X(0.015) });
  cast.push({ k: 'veado', x: Math.min(X(0.455), (i0 + i1) / 2), y: it + 2, h: U(0.22), kind: 'graze', d: 1 });
  cast.push({ k: 'teiu', x: teiuX, y: teiuY, h: teiuW * 117 / 253, kind: 'bask', d: 1 });
  cast.push({ k: 'perereca', x: frogX, y: frogY, h: frogH, kind: 'frog', d: 1 });
  cast.push({ k: 'quati', x: X(0.935), y: cy - 8, h: U(0.1), kind: 'sniff', d: -1 });
  cast.push({ k: 'tatu', x: X(0.125), y: Y(0.995), h: U(0.08), kind: 'sniff', d: 1 });
  return { markup: out.join(''), cast };
}

/**
 * Size unit for the hero's animals and birds: px per reference px (the reference hero is 1981 x 794). On narrower
 * screens the width limits it, so the cast does not crowd the type and the figure.
 * @param {number} W @param {number} H
 */
export function heroUnit(W, H) { return Math.min(H / 794, (W / 1981) * 1.25); }

/** A leaf pair on a short drooping petiole at (x, y), for the hero boughs. */
function pair(x, y, dir, size, rnd, up = false) {
  // Hanging down and out to one side (dir), the two blades fanning ±32° around the petiole.
  const a0 = (up ? -55 : 50) + (rnd() - 0.5) * 30, base = dir > 0 ? a0 : 180 - a0, r = base * Math.PI / 180;
  const ex = x + Math.cos(r) * size * 0.3, ey = y + Math.sin(r) * size * 0.3;
  let m = `<path class="hb-petiole" d="M${f(x)} ${f(y)}Q${f((x + ex) / 2 + dir * 3)} ${f((y + ey) / 2 - 2)} ${f(ex)} ${f(ey)}"/>`;
  for (const s of [-1, 1]) m += leaf(ex, ey, base + s * 32, size * (0.85 + rnd() * 0.25), size * 0.22, s > 0 ? 'hb-leaf' : 'hb-leaf2');
  return m;
}

/** Orange tubular flower spike (heliconia-like) at (x, y). */
function spike(x, y, size, rnd, n = 6) {
  let m = '';
  for (let i = 0; i < n; i++) {
    const a = -150 + (i / (n - 1)) * 120 + (rnd() - 0.5) * 12, r = a * Math.PI / 180, L = size * (0.75 + rnd() * 0.4);
    const ex = x + Math.cos(r) * L, ey = y + Math.sin(r) * L, nx = -Math.sin(r) * size * 0.12, ny = Math.cos(r) * size * 0.12;
    m += `<path class="hb-flower" d="M${f(x + nx * 0.6)} ${f(y + ny * 0.6)}L${f(ex + nx)} ${f(ey + ny)}Q${f(ex + Math.cos(r) * 5)} ${f(ey + Math.sin(r) * 5)} ${f(ex - nx)} ${f(ey - ny)}L${f(x - nx * 0.6)} ${f(y - ny * 0.6)}Z"/>`;
    m += `<path class="hb-flower-tip" d="M${f(ex + nx)} ${f(ey + ny)}Q${f(ex + Math.cos(r) * 5)} ${f(ey + Math.sin(r) * 5)} ${f(ex - nx)} ${f(ey - ny)}"/>`;
  }
  return m;
}

/**
 * The two desktop hero boughs: a thick sagging bough from the left edge (toucan at the tip, sloth near the edge) and a
 * slender green-brown stem from the right (saíra at the tip, heliconia spikes, the hummingbird hovering by them).
 * Paths in hero px; `main` is the centre line to measure along.
 * @returns {{id: string, markup: string, main: string, base: [number, number], tip: [number, number]}[]}
 */
export function heroBoughs({ W, H }) {
  const rnd = mulberry32(777), k = H / 794;
  const X = (p) => p * W, Y = (p) => p * H;
  const lPts = [[-12, Y(0.168)], [X(0.1), Y(0.152)], [X(0.22), Y(0.142)], [X(0.34), Y(0.122)], [X(0.47), Y(0.105)]];
  const rPts = [[W + 12, Y(0.43)], [X(0.95), Y(0.36)], [X(0.88), Y(0.25)], [X(0.8), Y(0.15)], [X(0.71), Y(0.085)]];
  const along = (pts, t) => {
    const s = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(s)), u = s - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u];
  };
  const leaves = (pts, n, size, from = 0.06, to = 0.92) => {
    let m = '';
    for (let i = 0; i < n; i++) {
      const t = from + (i / (n - 1)) * (to - from) + (rnd() - 0.5) * 0.02;
      const [x, y] = along(pts, t);
      // Alternating: one pair rising above the bough, the next hanging below, leaning either way.
      m += pair(x, y + (i % 2 ? -1 : 2), rnd() < 0.5 ? 1 : -1, size * (0.85 + rnd() * 0.3), rnd, i % 2 === 1);
    }
    return m;
  };
  const left = smoothD(lPts), right = smoothD(rPts);
  // Twigs off the right stem where the flowers hang; the hummingbird hovers to their right.
  const [fx, fy] = along(rPts, 0.4), [gx, gy] = along(rPts, 0.72);
  const twig = `M${f(fx)} ${f(fy)}Q${f(fx + 14 * k)} ${f(fy - 18 * k)} ${f(fx + 26 * k)} ${f(fy - 40 * k)}M${f(gx)} ${f(gy)}Q${f(gx + 8 * k)} ${f(gy - 10 * k)} ${f(gx + 16 * k)} ${f(gy - 24 * k)}`;
  return [
    {
      id: 'left', main: left, base: lPts[0], tip: lPts[lPts.length - 1],
      markup: `<path class="hb-bark-edge" d="${left}"/><path class="hb-bark" d="${left}"/>${leaves(lPts, 18, Y(0.036), 0.12, 0.95)}`,
    },
    {
      id: 'right', main: right, base: rPts[0], tip: rPts[rPts.length - 1],
      markup: `<path class="hb-stem-edge" d="${right}"/><path class="hb-stem" d="${right}"/><path class="hb-stem" d="${twig}" style="stroke-width:${f(2 * k)}"/>`
        + `${leaves(rPts, 14, Y(0.034), 0.04, 0.92)}${spike(fx + 26 * k, fy - 40 * k, 30 * k, rnd, 6)}${spike(gx + 16 * k, gy - 24 * k, 20 * k, rnd, 4)}`,
    },
  ];
}

/** Where the hummingbird hovers on desktop (by the big flower spike). */
export const HUMMER = { x: 0.935, y: 0.255 };
