import { mulberry32 } from './branches.js';

/**
 * Ink-sketch bird rigs for real Atlantic Forest species (field-notebook style): outline strokes with a thicker underside,
 * short hatching, feather strokes and a soft watercolour wash per species. Drawn in code on a 100 x 80 grid facing right,
 * feet at (46, 72); the viewBox is widened (-6 -8 116 92) so long bills and tails are never clipped. Path coordinates are
 * jittered with a seeded generator for a hand-drawn wobble.
 * Rig parts: .tail .head .w-fold .w-up .w-mid .w-down; pivots (SVG user units): head (60, 32), tail (30, 50), squash (46, 72).
 */
export const FEET = { x: 46, y: 72 };
export const PIVOT = { head: '60 32', tail: '30 50', rig: '46 72' };
const VB = { x: -6, y: -8, w: 116, h: 92 };

// Shared flight wing poses (outline + primaries as short strokes).
const WING = {
  up: { o: 'M46 40C40 22 30 10 14 6C20 18 26 30 40 46Z', f: 'M16 8C22 16 28 26 40 40M22 11C26 20 32 30 42 42M28 15C31 23 35 32 43 43' },
  mid: { o: 'M46 40C36 36 22 34 8 38C22 44 34 48 44 48Z', f: 'M10 38C22 40 34 44 46 44M14 41C24 43 34 46 44 46M20 40C28 41 36 43 44 43' },
  down: { o: 'M46 42C40 54 32 64 20 72C34 68 46 60 52 50Z', f: 'M22 70C32 62 40 54 46 44M28 70C38 64 46 58 50 48M33 69C41 63 47 57 51 49' },
};
const withWash = (w, col) => Object.fromEntries(Object.entries(w).map(([k, v]) => [k, { ...v, wash: [[v.o, col, 0.35]] }]));

export const SPECIES = {
  // Saíra-sete-cores (Tangara seledon): compact, short conical bill, medium tail; turquoise head, golden nape, black back,
  // blue belly, orange rump.
  saira: {
    tail: { o: 'M33 51L6 62L9 68L39 61', f: 'M31 54L11 63M35 57L14 66M37 59L18 67', wash: [['M33 51L6 62L9 68L39 61Z', '#16201A', 0.55], ['M9 68L39 61L39 58L8 65Z', '#2BB5A0', 0.6]] },
    body: {
      o: 'M28 46C28 33 39 26 52 27C64 28 72 37 70 49C68 60 58 67 46 66C35 65 28 57 28 46Z',
      u: 'M30 55C34 63 42 67 48 66C57 66 65 61 69 52',
      h: 'M34 36L38 30M38 38L43 31M42 39L47 32M33 41L38 36M31 45L35 41M46 36L50 30',
      wash: [['M34 50C44 46 60 46 69 46C68 58 58 66 47 66C38 65 33 58 34 50Z', '#4B4DB8', 0.6], ['M36 56C42 58 48 58 53 56C49 63 42 63 37 60Z', '#79B35A', 0.6], ['M30 46C29 35 40 27 52 28C58 29 61 33 59 38C48 36 38 40 30 46Z', '#16201A', 0.7], ['M49 28C56 28 61 32 61 38C56 37 52 35 47 33Z', '#D8C230', 0.8], ['M28 47C29 42 34 40 39 43C38 48 33 51 28 50Z', '#F28C1C', 0.85], ['M31 41C34 39 37 40 39 43C36 42 33 42 31 41Z', '#F2D21C', 0.8]],
    },
    fold: { o: 'M38 42C47 38 58 43 62 53C54 57 44 55 38 47Z', f: 'M42 44L58 52M40 47L55 55M44 42L60 49', wash: [['M38 42C47 38 58 43 62 53C54 57 44 55 38 47Z', '#16201A', 0.6], ['M40 48C46 52 54 55 61 52C57 57 46 57 40 48Z', '#2BB5A0', 0.7]] },
    head: {
      o: 'M53 29C53 21 59 16 66 17C73 18 77 24 76 31C75 38 69 42 62 41C56 40 53 35 53 29Z',
      wash: [['M53 29C53 21 59 16 66 17C73 18 77 24 76 31C75 38 69 42 62 41C56 40 53 35 53 29Z', '#2BB5A0', 0.7], ['M53 30C53 24 56 20 60 19C57 23 56 27 56 33Z', '#9CC24A', 0.5]],
      bill: { o: 'M75 25L88 31L75 37Z', solid: true }, eye: [67.5, 26.5, 1.7],
    },
    legs: 'M46 65V72M54 64V71M43 72H49M51 71H57',
    wings: WING, wingWash: '#16201A',
  },
  // Tiê-sangue (Ramphocelus bresilius), male: compact tanager, blood-red body and head, black wings and tail, a stout
  // bill whose lower mandible has the swollen silvery-white base.
  tie: {
    tail: { o: 'M33 51L5 61L8 68L39 61', f: 'M31 54L10 62M35 57L13 66M37 59L17 67', wash: [['M33 51L5 61L8 68L39 61Z', '#16201A', 0.78]] },
    body: {
      o: 'M28 46C28 33 39 26 52 27C64 28 72 37 70 49C68 60 58 67 46 66C35 65 28 57 28 46Z',
      u: 'M30 55C34 63 42 67 48 66C57 66 65 61 69 52',
      h: 'M34 36L38 30M38 38L43 31M42 39L47 32M33 41L38 36M31 45L35 41M46 36L50 30',
      wash: [['M28 46C28 33 39 26 52 27C64 28 72 37 70 49C68 60 58 67 46 66C35 65 28 57 28 46Z', '#C21A2C', 0.78], ['M30 44C31 35 40 29 51 29C56 30 58 33 57 37C47 36 38 40 30 44Z', '#7E0E1C', 0.55]],
    },
    fold: { o: 'M38 42C47 38 58 43 62 53C54 57 44 55 38 47Z', f: 'M42 44L58 52M40 47L55 55M44 42L60 49', wash: [['M38 42C47 38 58 43 62 53C54 57 44 55 38 47Z', '#16201A', 0.8]] },
    head: {
      o: 'M53 29C53 21 59 16 66 17C73 18 77 24 76 31C75 38 69 42 62 41C56 40 53 35 53 29Z',
      wash: [['M53 29C53 21 59 16 66 17C73 18 77 24 76 31C75 38 69 42 62 41C56 40 53 35 53 29Z', '#C21A2C', 0.82]],
      bill: {
        o: 'M74 23L90 30.5L74 39Z', line: 'M75 31L89 30.8',
        wash: [['M74 23L90 30.5L75 31Z', '#16201A', 0.85], ['M75 31L89 31L74 39Z', '#E3E8EA', 0.95]],
      },
      eye: [67.5, 26.5, 1.7],
    },
    legs: 'M46 65V72M54 64V71M43 72H49M51 71H57',
    wings: WING, wingWash: '#16201A',
  },
  // Sabiá-laranjeira (Turdus rufiventris): slim, upright, long tail, thin straight bill; grey-brown back, rufous belly.
  sabia: {
    tail: { o: 'M42 54L13 74L18 79L50 61', f: 'M40 57L16 74M45 58L20 77M48 60L25 78', wash: [['M42 54L13 74L18 79L50 61Z', '#7A6A55', 0.4]] },
    body: {
      o: 'M36 50C34 34 40 20 50 16C60 14 68 24 67 38C66 52 58 60 50 60C42 60 37 56 36 50Z',
      u: 'M38 54C42 60 48 62 53 60C60 58 65 50 66 42',
      h: 'M38 30L42 26M37 36L42 30M37 42L41 38M40 24L44 21',
      wash: [['M36 50C34 34 40 20 50 16C54 22 52 40 52 56C44 60 38 56 36 50Z', '#8A7A63', 0.5], ['M52 30C64 30 68 44 62 54C58 59 50 59 46 55C44 46 46 36 52 30Z', '#C8642A', 0.55]],
    },
    fold: { o: 'M42 30C52 28 61 35 62 46C55 50 46 46 42 38Z', f: 'M44 33L58 44M43 37L56 47', wash: [['M42 30C52 28 61 35 62 46C55 50 46 46 42 38Z', '#7A6A55', 0.35]] },
    head: {
      o: 'M50 17C50 10 55 6 61 6C67 7 70 12 69 18C68 23 63 26 58 25C53 24 50 21 50 17Z', h: 'M60 20L63 24M57 19L60 23',
      wash: [['M50 17C50 10 55 6 61 6C67 7 70 12 69 18C68 23 63 26 58 25C53 24 50 21 50 17Z', '#7A6A55', 0.45]],
      bill: { o: 'M69 12L90 14L69 17.5Z', wash: [['M69 12L90 14L69 17.5Z', '#D8A02A', 0.65]] }, eye: [62.5, 12.5, 1.5],
    },
    legs: 'M45 59L44 72M52 59L53 71M40 72H48M49 71H57',
    wings: WING, wingWash: '#7A6A55',
  },
  // Beija-flor: tiny body, long straight needle bill, forked tail attached to the body; iridescent green, white chest spot.
  beija: {
    tail: { o: 'M42 60L22 76L28 79L36 72L38 80L48 63', f: 'M40 64L26 76M44 66L38 78', wash: [['M42 60L22 76L28 79L36 72L38 80L48 63Z', '#2E6B4A', 0.4]] },
    body: {
      o: 'M38 58C36 50 42 44 50 44C58 44 62 50 60 57C58 64 50 68 44 66C40 64 38 62 38 58Z',
      u: 'M40 62C44 67 52 67 57 62', h: 'M40 50L44 47M42 54L47 49',
      wash: [['M38 58C36 50 42 44 50 44C58 44 62 50 60 57C58 64 50 68 44 66C40 64 38 62 38 58Z', '#2E9E5B', 0.5]],
      spot: 'M55 52C58 51 60 53 59 55C57 56 55 55 55 52Z',
    },
    fold: { o: 'M40 54C46 58 54 59 58 55', f: 'M42 52C47 55 53 56 56 53', wash: [] },
    head: {
      o: 'M53 42C53 37 57 34 61 34C66 34 69 38 67 43C65 47 60 48 57 47C54 46 53 44 53 42Z',
      wash: [['M53 42C53 37 57 34 61 34C66 34 69 38 67 43C65 47 60 48 57 47C54 46 53 44 53 42Z', '#1E8A4A', 0.5]],
      bill: { o: 'M67 39L99 31L99 32.6L67 42Z', solid: true }, eye: [62.5, 38.5, 1.3],
    },
    legs: '',
    wings: {
      up: { o: 'M48 48C44 28 36 12 18 4C20 18 28 36 42 54Z', f: 'M20 6C28 16 34 30 44 50M26 8C30 18 36 32 45 52', arc: 'M48 48C45 30 38 14 22 2' },
      mid: { o: 'M48 48C38 42 24 38 6 40C22 52 36 58 46 56Z', f: 'M8 41C22 44 34 50 46 52M12 44C24 48 36 54 46 55', arc: 'M48 48C38 41 22 36 4 38' },
      down: { o: 'M50 52C46 64 40 72 30 78C42 74 52 68 56 60Z', f: 'M32 76C40 68 46 62 52 56M38 76C44 70 50 64 54 58', arc: 'M50 52C47 66 42 74 32 80' },
    },
    wingWash: '#6B7A6A',
  },
  // Tucano-de-bico-verde (Ramphastos dicolorus): black body with yellow bib, bill about a third of the body length
  // (green and yellow with a red tip).
  tucano: {
    tail: { o: 'M26 52L1 66L5 72L32 59', f: 'M28 54L6 67M31 56L9 70', solid: true },
    body: {
      o: 'M22 52C20 38 31 26 45 26C58 26 66 34 64 47C62 60 52 68 40 68C30 68 24 62 22 52Z', solid: true,
      u: 'M24 58C28 65 36 69 42 68C52 67 60 62 63 52',
      wash: [['M50 30C62 30 66 42 62 52C58 58 50 56 48 46Z', '#E8C24A', 0.65], ['M26 58C30 63 35 64 37 62C33 58 28 56 26 58Z', '#C23A2A', 0.6]],
    },
    fold: { o: 'M32 44C41 55 53 57 61 50', f: 'M34 46C42 54 52 56 58 51', paper: true, wash: [] },
    head: {
      o: 'M50 22C50 14 56 10 62 11C68 12 71 18 70 25C68 31 61 34 56 33C52 31 50 27 50 22Z', solid: true, wash: [],
      bill: {
        o: 'M66 15C80 10 96 14 99 25C96 31 82 32 68 30Z', line: 'M68 22C80 20 92 21 98 24',
        wash: [['M66 15C80 10 96 14 99 25C96 31 82 32 68 30Z', '#A9C23A', 0.6], ['M90 13C96 16 99 20 99 25C96 28 92 29 90 29Z', '#C23A2A', 0.7]],
      },
      eye: [62, 19, 1.7], light: true,
    },
    legs: 'M43 68V72M50 67V71M39 72H46M47 71H54',
    wings: WING, wingWash: '#16201A',
  },
};

const NS = 'http://www.w3.org/2000/svg';

function ensureDefs() {
  if (document.getElementById('decor-defs')) return;
  const s = document.createElementNS(NS, 'svg');
  s.id = 'decor-defs';
  s.setAttribute('width', '0');
  s.setAttribute('height', '0');
  s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<defs><filter id="decor-wash" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="1.3"/></filter></defs>';
  document.body.appendChild(s);
}

/** Builds the SVG markup of one species (strings are jittered for a hand-drawn wobble). */
function markup(key, s) {
  const rnd = mulberry32(key.length * 7919 + key.charCodeAt(0));
  const jit = (d) => d.replace(/-?\d+\.?\d*/g, (n) => (parseFloat(n) + (rnd() - 0.5) * 0.9).toFixed(1));
  const path = (cls, d) => (d ? `<path class="${cls}" d="${jit(d)}"/>` : '');
  const washes = (list) => (list?.length ? `<g class="washes">${list.map(([d, c, o]) => `<path class="wc" d="${d}" style="fill:${c};opacity:${o}"/>`).join('')}</g>` : '');
  const part = (p, solid) => `${washes(p.wash)}${path(solid || p.solid ? 'o solid' : 'o', p.o)}${path('u', p.u)}${path('h', p.h)}${path(p.paper ? 'f pf' : 'f', p.f)}`;
  const wing = (pose) => {
    const w = s.wings[pose];
    return `<g class="w-${pose}">${washes([[w.o, s.wingWash, 0.35]])}${path('o', w.o)}${path('f', w.f)}${w.arc ? path('arc', w.arc) : ''}</g>`;
  };
  const h = s.head;
  const bill = h.bill.solid ? path('o solid', h.bill.o) : `${washes(h.bill.wash)}${path('o', h.bill.o)}${path('f', h.bill.line)}`;
  return `<g class="rig">
<g class="tail">${part(s.tail)}</g>
${path('o', s.legs)}
${part(s.body)}${s.body.spot ? `<path class="spot" d="${s.body.spot}"/>` : ''}
<g class="w-fold">${part(s.fold)}</g>
${wing('up')}${wing('mid')}${wing('down')}
<g class="head">${part(h)}${bill}<circle class="eye${h.light ? ' light' : ''}" cx="${h.eye[0]}" cy="${h.eye[1]}" r="${h.eye[2]}"/></g>
</g>`;
}

/**
 * Builds a bird rig element. Class hooks: .rig .tail .head .w-fold .w-up .w-mid .w-down. Colour comes from CSS (ink) and
 * the species washes.
 * @param {keyof typeof SPECIES} key
 * @param {number} width body width in px (the element is 1.16x wider: room for bills and tails)
 * @returns {{el: HTMLElement, feet: {x: number, y: number}, rig: SVGGElement, head: SVGGElement, tail: SVGGElement, wings: Record<'fold'|'up'|'mid'|'down', SVGGElement>}}
 *  feet: position of the perch contact point inside the element, in px
 */
export function createBird(key, width) {
  ensureDefs();
  const s = SPECIES[key];
  const W = width * (VB.w / 100);
  const H = W * (VB.h / VB.w);
  const feet = { x: ((FEET.x - VB.x) / VB.w) * W, y: ((FEET.y - VB.y) / VB.h) * H };
  const el = document.createElement('div');
  el.className = 'decor-bird bird-' + key;
  el.style.width = W + 'px';
  el.style.height = H + 'px';
  el.style.marginLeft = -feet.x + 'px';
  el.style.marginTop = -feet.y + 'px';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${VB.x} ${VB.y} ${VB.w} ${VB.h}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = markup(key, s);
  el.appendChild(svg);
  const q = (c) => svg.querySelector(c);
  return {
    el, feet, rig: q('.rig'), head: q('.head'), tail: q('.tail'),
    wings: { fold: q('.w-fold'), up: q('.w-up'), mid: q('.w-mid'), down: q('.w-down') },
  };
}
