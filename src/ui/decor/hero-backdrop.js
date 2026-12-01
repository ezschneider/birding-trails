import { mulberry32 } from './branches.js';

/**
 * Faint ink backdrop for the hero: far ranges, a mid-ground forest edge with juçara palms, a ground line with grass and
 * a pond, and sketched animals of the Atlantic Forest (veado-catingueiro, capivara, pato-do-mato, teiú). Drawn in the
 * field-notebook ink, much lighter than the foreground, so the page reads as a place without competing with the type.
 * Everything is plain SVG strings; positions are fractions of the hero, laid out away from the text column.
 */

// Animals in their own boxes (facing as drawn). o: outline, u: heavier underside, h: hatching, eye: [x, y, r].
const ANIMALS = {
  // Veado-catingueiro (Mazama gouazoubira): small, compact deer facing left, short neck, big ears, spike antlers,
  // slender legs. Box 116 x 100.
  deer: {
    box: [116, 100],
    o: [
      'M34 47C40 39 62 37 84 40C96 42 103 50 100 60C97 68 84 71 64 70C48 69 36 64 34 47Z',
      'M37 51C32 45 29 39 27 33', 'M46 42C42 37 38 32 35 28',
      'M35 28C33 23 28 21 23 22C17 23 11 26 9 30C11 33 17 34 24 33C28 32 32 30 34 27',
      'M43 69L41 86L40 98', 'M51 70L52 86L53 98', 'M86 68C90 76 88 85 86 98', 'M96 63C101 73 98 85 96 98',
      'M100 51C104 49 106 52 103 55',
    ],
    ear: 'M32 24C33 18 37 15 40 15C40 19 37 23 34 25',
    u: 'M38 66C52 73 78 74 97 65',
    h: 'M58 43L61 49M66 42L69 48M74 42L77 48M82 43L85 49M89 46L92 51M44 49L47 54',
    extra: 'M29 22L27 14M31 22L32 14M30 25C29 21 31 19 33 19',
    eye: [22, 26, 1.4],
  },
  // Capivara (Hydrochoerus hydrochaeris): barrel body, blunt square head, small ears, short legs. Box 112 x 60.
  capybara: {
    box: [112, 60],
    o: [
      'M16 30C16 16 32 9 56 9C80 9 98 16 102 30C104 42 96 48 82 48L26 48C18 46 14 40 16 30Z',
      'M17 22C9 20 3 23 3 31C3 38 9 41 16 40',
      'M20 15C20 10 25 10 25 15',
      'M26 48L26 57M38 48L38 57M80 48L80 57M92 46L92 57',
    ],
    u: 'M22 47C40 51 70 51 92 46',
    h: 'M40 14L43 20M52 12L55 19M64 12L67 19M76 13L79 20M88 17L90 23M46 24L49 30M60 23L63 29M74 24L77 30',
    eye: [12, 26, 1.4],
  },
  // Pato-do-mato (Cairina moschata), on the water: low body, tail up, head with short bill. Box 84 x 46.
  duck: {
    box: [84, 46],
    o: [
      'M10 34C10 24 24 20 40 22C52 23 58 26 64 30C66 35 60 40 46 42C30 44 14 42 10 34Z',
      'M10 32C6 28 4 24 6 21C10 23 12 26 14 28',
      'M55 27C57 19 59 13 65 11C71 10 75 13 75 17C75 21 71 23 67 23C63 24 61 27 61 31',
      'M75 15L83 17L75 19',
    ],
    u: 'M14 40C28 44 48 44 62 37',
    h: 'M24 28C34 26 46 28 54 32M28 32C38 30 48 32 56 35',
    eye: [69, 15, 1.3],
  },
  // Teiú (Salvator merianae) on a rock: long body, banded, splayed legs, long tail. Box 150 x 44.
  lizard: {
    box: [150, 44],
    o: [
      'M12 25C22 19 42 17 62 19C82 21 98 23 112 25C124 27 136 30 148 35',
      'M16 28C32 32 52 32 72 30C92 30 106 30 118 30',
      'M12 25C8 23 3 23 1 25C3 28 9 30 16 28',
      'M32 30L28 37L22 39M36 31L40 37L46 39M82 30L78 37L72 39M88 30L92 37L98 39',
    ],
    u: 'M-4 43C12 38 42 35 72 39C102 37 132 39 154 44',
    h: 'M40 20L42 30M52 19L54 31M64 20L66 30M76 21L78 30M88 23L90 30M100 24L101 30',
    eye: [7, 24, 1.1],
  },
};

const f = (n) => n.toFixed(1);

function jitter(d, rnd, amt) {
  return d.replace(/-?\d+\.?\d*/g, (n) => f(parseFloat(n) + (rnd() - 0.5) * amt));
}

/** One animal as an SVG group placed at (x, y) (bottom-left of its box) with a scale and optional mirror. */
function animal(kind, x, y, s, flip, rnd, cls = '') {
  const a = ANIMALS[kind];
  const [bw, bh] = a.box;
  const t = `translate(${f(x)} ${f(y - bh * s)}) scale(${flip ? -s : s} ${s})${flip ? ` translate(${-bw} 0)` : ''}`;
  const paths = a.o.map((d) => `<path class="bd-o" d="${jitter(d, rnd, 0.8)}"/>`).join('')
    + (a.u ? `<path class="bd-u" d="${jitter(a.u, rnd, 0.8)}"/>` : '')
    + (a.h ? `<path class="bd-h" d="${jitter(a.h, rnd, 0.6)}"/>` : '')
    + (a.extra ? `<path class="bd-o" d="${a.extra}"/>` : '')
    + (a.ear ? `<path class="bd-o bd-ear" d="${a.ear}"/>` : '')
    + `<circle class="bd-eye" cx="${a.eye[0]}" cy="${a.eye[1]}" r="${a.eye[2]}"/>`;
  return `<g class="bd-animal bd-${kind} ${cls}" transform="${t}">${paths}</g>`;
}

/** A wavy line across [x0, x1] around y with a seeded fractal undulation. */
function ridge(x0, x1, y, amp, rnd, step = 14) {
  const ph = rnd() * 6, f1 = 0.004 + rnd() * 0.004, f2 = 0.017 + rnd() * 0.01;
  let d = '';
  for (let x = x0; x <= x1; x += step) {
    const yy = y + amp * Math.sin(f1 * x + ph) + amp * 0.35 * Math.sin(f2 * x + ph * 2) + (rnd() - 0.5) * 1.5;
    d += (d ? 'L' : 'M') + f(x) + ' ' + f(yy);
  }
  return d;
}

/** A tree line of rounded crowns between x0 and x1 standing on y (crown heights ~h), with a few trunks. */
function canopy(x0, x1, y, h, rnd) {
  let d = '', x = x0, trunks = '';
  d = `M${f(x0)} ${f(y)}`;
  while (x < x1) {
    const w = 26 + rnd() * 40, top = y - h * (0.55 + rnd() * 0.6);
    d += `C${f(x + w * 0.05)} ${f(top)} ${f(x + w * 0.95)} ${f(top)} ${f(x + w)} ${f(y - h * 0.25 * rnd())}`;
    if (rnd() < 0.3) trunks += `M${f(x + w * 0.5)} ${f(y - h * 0.15)}L${f(x + w * 0.5 + (rnd() - 0.5) * 3)} ${f(y + h * 0.35)}`;
    x += w;
  }
  return { d, trunks };
}

/** A juçara palm (Euterpe edulis): slim trunk and drooping fronds. */
function palm(x, y, h, rnd) {
  const top = y - h;
  let d = `M${f(x)} ${f(y)}C${f(x + 2)} ${f(y - h * 0.4)} ${f(x - 2)} ${f(y - h * 0.7)} ${f(x + 1)} ${f(top)}`;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI + (i / 6) * Math.PI + (rnd() - 0.5) * 0.2, len = h * (0.28 + rnd() * 0.1);
    const ex = x + 1 + Math.cos(a) * len, ey = top + Math.sin(a) * len * 0.45 + len * 0.35;
    d += `M${f(x + 1)} ${f(top)}Q${f(x + 1 + Math.cos(a) * len * 0.6)} ${f(top - len * 0.25)} ${f(ex)} ${f(ey)}`;
  }
  return d;
}

/** Grass tufts along a ground line. */
function grass(x0, x1, y, rnd, every = 70) {
  let d = '';
  for (let x = x0 + rnd() * every; x < x1; x += every * (0.6 + rnd() * 0.8)) {
    const n = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const bx = x + i * 3, hgt = 10 + rnd() * 14, lean = (rnd() - 0.5) * 10;
      d += `M${f(bx)} ${f(y)}Q${f(bx + lean * 0.3)} ${f(y - hgt * 0.6)} ${f(bx + lean)} ${f(y - hgt)}`;
    }
  }
  return d;
}

/**
 * Builds the backdrop markup for a hero of W x H. `avoid` is the text block box; `art` the sketch's drawn box.
 * Returns an SVG group string (to be inserted at the back of the hero decor layer).
 * @param {{W: number, H: number, avoid: {l: number, t: number, r: number, b: number}, art: {l: number, t: number, r: number, b: number}, mobile: boolean}} o
 */
/** Distant birds in flight: small open "v" strokes. */
function flock(x0, x1, y0, y1, n, rnd) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0), w = 5 + rnd() * 5;
    d += `M${f(x - w)} ${f(y - w * 0.4)}Q${f(x - w * 0.4)} ${f(y - w * 0.55)} ${f(x)} ${f(y)}Q${f(x + w * 0.4)} ${f(y - w * 0.55)} ${f(x + w)} ${f(y - w * 0.4)}`;
  }
  return d;
}

/** A long low cloud: a flat base with a few soft bumps. */
function cloud(x, y, w, rnd) {
  let d = `M${f(x)} ${f(y)}`, cx = x;
  while (cx < x + w) {
    const bw = 18 + rnd() * 30, bh = 6 + rnd() * 10;
    d += `C${f(cx + bw * 0.1)} ${f(y - bh)} ${f(cx + bw * 0.9)} ${f(y - bh)} ${f(cx + bw)} ${f(y)}`;
    cx += bw;
  }
  return d + `M${f(x - 10)} ${f(y + 2)}L${f(cx + 14)} ${f(y + 2)}`;
}

/** A fern clump: arching fronds with short leaflets. */
function fern(x, y, h, rnd) {
  let d = '';
  for (let i = 0; i < 4; i++) {
    const dir = i % 2 ? 1 : -1, len = h * (0.7 + rnd() * 0.4), lean = dir * (0.35 + rnd() * 0.5);
    const ex = x + lean * len, ey = y - len * (0.55 + rnd() * 0.2);
    d += `M${f(x)} ${f(y)}Q${f(x + lean * len * 0.2)} ${f(y - len)} ${f(ex)} ${f(ey)}`;
    for (let k = 1; k < 6; k++) {
      const t = k / 6, px = x + (ex - x) * t + lean * len * 0.2 * (1 - t) * t * 4, py = y + (ey - y) * t - len * 0.45 * Math.sin(Math.PI * t * 0.8);
      d += `M${f(px)} ${f(py)}l${f(dir * 5)} ${f(3)}M${f(px)} ${f(py)}l${f(-dir * 2)} ${f(5)}`;
    }
  }
  return d;
}

export function backdropMarkup({ W, H, avoid, art, mobile }) {
  const rnd = mulberry32(1307);
  const parts = [];
  // Phones: the sketch sits above the type, so only the ground band (below the buttons) is drawn.
  if (!mobile) {
  // Far ranges: two faint ridges in the upper middle, starting past the type so no line runs behind it.
  const farX = mobile ? -20 : avoid.r + 24;
  parts.push(`<path class="bd-far" d="${ridge(farX, W + 20, H * 0.4, H * 0.035, rnd)}"/>`);
  parts.push(`<path class="bd-far" d="${ridge(farX + 40, W + 20, H * 0.47, H * 0.03, rnd)}"/>`);
  // Mid-ground forest edge behind the photographer, with juçara palms.
  const forestY = H * (mobile ? 0.5 : 0.6);
  const c = canopy(mobile ? W * 0.55 : avoid.r + 60, W + 40, forestY, H * 0.08, rnd);
  parts.push(`<path class="bd-mid" d="${c.d}"/><path class="bd-mid bd-thin" d="${c.trunks}"/>`);
  const palms = mobile ? [[W * 0.9, H * 0.14]] : [[avoid.r + 110, H * 0.24], [avoid.r + 150, H * 0.18], [W * 0.97, H * 0.26]];
  for (const [px, ph] of palms) parts.push(`<path class="bd-mid bd-thin" d="${palm(px, forestY + 6, ph, rnd)}"/>`);
  }
  // Sky: a few long clouds and distant birds between the type and the right-hand bough.
  if (!mobile) {
    parts.push(`<path class="bd-far" d="${cloud(avoid.r + 60, H * 0.16, W * 0.16, rnd)}${cloud(W * 0.62, H * 0.27, W * 0.12, rnd)}"/>`);
    parts.push(`<path class="bd-mid bd-thin" d="${flock(avoid.r + 80, W * 0.72, H * 0.08, H * 0.3, 6, rnd)}"/>`);
    // A farther, lighter tree line on the upper range.
    const far = canopy(avoid.r + 30, W + 40, H * 0.45, H * 0.035, rnd);
    parts.push(`<path class="bd-far" d="${far.d}"/>`);
  }
  // Ground line with grass.
  const groundY = H * (mobile ? 0.975 : 0.935);
  parts.push(`<path class="bd-near" d="${ridge(-20, W + 20, groundY, 4, rnd, 20)}"/>`);
  parts.push(`<path class="bd-near bd-thin" d="${grass(0, W, groundY, rnd, mobile ? 90 : 64)}"/>`);
  // The clearing below the buttons, left to right: teiú on its rock, the pond with the duck, the deer drinking at the
  // bank, and the capybara when there is room before the sketch.
  const s = mobile ? 0.6 : Math.min(1.25, Math.max(0.85, W / 1400));
  let x = mobile ? Math.max(W * 0.44, 170) : 236;
  const bandR = mobile ? W * 0.98 : art.l + 70;
  if (!mobile) { parts.push(animal('lizard', x, groundY + 1, s, false, rnd)); x += 160 * s; }
  const pondW = (mobile ? 150 : 170) * s, pondY = groundY - 6;
  parts.push(`<g class="bd-water"><path class="bd-near" d="M${f(x)} ${f(pondY)}C${f(x + pondW * 0.25)} ${f(pondY - 14 * s)} ${f(x + pondW * 0.75)} ${f(pondY - 14 * s)} ${f(x + pondW)} ${f(pondY)}"/>`
    + `<path class="bd-ripple" d="M${f(x + pondW * 0.12)} ${f(pondY - 4)}h${f(pondW * 0.22)}M${f(x + pondW * 0.55)} ${f(pondY - 7)}h${f(pondW * 0.25)}M${f(x + pondW * 0.3)} ${f(pondY - 1)}h${f(pondW * 0.32)}"/></g>`);
  parts.push(animal('duck', x + pondW * 0.3, pondY - 3, s * 0.9, false, rnd, 'bd-bob'));
  x += pondW + 6 * s;
  if (x + 116 * s <= bandR) { parts.push(animal('deer', x + 4 * s, groundY + 2, s, false, rnd, 'bd-ears')); x += 128 * s; }
  if (x + 112 * s <= bandR) { parts.push(animal('capybara', x, groundY + 2, s * 0.9, true, rnd)); x += 120 * s; }
  // Ferns in the clearing: one by the rock, one by the pond, one where the clearing meets the sketch.
  const ferns = mobile ? [W * 0.85] : [214, 236 + 160 * s + pondW * 0.98, Math.min(x + 10, bandR - 10)];
  for (const fx of ferns) parts.push(`<path class="bd-near bd-thin" d="${fern(fx, groundY, 34 * s, rnd)}"/>`);
  return `<g class="hero-backdrop">${parts.join('')}</g>`;
}
