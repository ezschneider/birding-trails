import { MODELS } from './bird-models.js';

/**
 * Landing birds drawn from the owner's own line drawings (bird-models.js): a generic songbird painted as several
 * species, a toucan, a woodpecker that clings to a snag, and a hummingbird that hovers. Each drawing keeps its strokes
 * as ink and gets soft watercolour washes per species, under the lines. All rigs face right.
 * Rig parts: .rig .tail .head .w-fold .w-up .w-mid .w-down; the flight wing poses are the folded wing (stroke + wash)
 * swung about the shoulder. Pivots come back with each bird, in SVG user units.
 */

// Species palettes, by region name of the model. a: wash opacity.
export const SPECIES = {
  // Tiê-sangue (Ramphocelus bresilia), as in the owner's reference: scarlet with darker red wings and tail.
  tie: { model: 'passaro', a: 0.9, c: { head: '#D23A2E', breast: '#D23A2E', back: '#A02B23', tail: '#962820', bill: '#3A3634' } },
  // Blue songbird of the owner's reference (sky-blue, darker blue wings), kept under the saíra key used by the decor.
  saira: { model: 'passaro', a: 0.9, c: { head: '#4AA9DC', breast: '#3FA6D8', back: '#2B78B0', tail: '#2A6FA4', bill: '#2B2E2C' } },
  // Sabiá-laranjeira (Turdus rufiventris): olive-brown above, rufous-orange belly, yellow bill.
  sabia: { model: 'passaro', a: 0.82, c: { head: '#8B7A5D', breast: '#D47A38', back: '#7A6850', tail: '#6B5B46', bill: '#CDA640' } },
  // Sanhaço-cinzento (Thraupis sayaca): blue-grey, bluer wings.
  sanhaco: { model: 'passaro', a: 0.82, c: { head: '#93AEC2', breast: '#AEBFCC', back: '#5E8EBD', tail: '#5E8EBD', bill: '#545B60' } },
  // Canário-da-terra (Sicalis flaveola): orange crown, yellow body, olive-streaked wings.
  canario: { model: 'passaro', a: 0.84, c: { head: '#E59A22', breast: '#F0C53A', back: '#B9A23A', tail: '#9F8C3C', bill: '#C9A27C' } },
  // Tucano-de-bico-verde (Ramphastos dicolorus): pale green bill, black, yellow-orange bib, red belly.
  tucano: { model: 'tucano', a: 0.86, c: { bill: '#C8D63A', billTip: '#E0642E', head: '#1E1E1E', bib: '#F0A030', back: '#1E1E1E', belly: '#D2452A', tail: '#1E1E1E' } },
  // Pica-pau-de-banda-branca (Dryocopus lineatus): red crest, buff face and front, black back.
  picapau: { model: 'picapau', a: 0.86, c: { crest: '#C8352B', face: '#DDD0A9', belly: '#DDD0A9', bill: '#8E9590', back: '#1E2220', tail: '#1E2220' } },
  // Hummingbird of the reference: green back, white belly (split by an invisible divider), dusky wings.
  beija: { model: 'beija', a: 0.84, c: { head: '#3F9467', body: '#4E9A5A', belly: '#FFFFFF', wingBack: '#8C8E86', wingFront: '#A2A398', tail: '#2E5C70' } },
};

// Per model: how much of the drawing `width` spans, flight wing angles (degrees, drawing space) and extras.
const RIG = {
  passaro: { span: 100, poses: { up: 80, mid: 25, down: -40 } },
  tucano: { span: 175, poses: { up: 75, mid: 22, down: -35 } },
  // The woodpecker clings by its claws; in flight the whole body tips forward to fly bill-first.
  picapau: { span: 92, poses: { up: -60, mid: -20, down: 30 }, flyRot: -82 },
  // Drawn with the wings raised; it never folds them (hovers instead of perching).
  // Its head line runs on down the back, so the head only nods a little.
  beija: { span: 115, poses: { up: 0, mid: 50, down: 95 }, hover: true, headTurn: 0.45 },
};
const PAD = 6;
const NS = 'http://www.w3.org/2000/svg';

function ensureDefs() {
  if (document.getElementById('decor-defs')) return;
  const s = document.createElementNS(NS, 'svg');
  s.id = 'decor-defs';
  s.setAttribute('width', '0');
  s.setAttribute('height', '0');
  s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  s.setAttribute('aria-hidden', 'true');
  // Wash blur relative to each wash group's own box, so big and small drawings soften alike.
  s.innerHTML = '<defs><filter id="decor-wash" x="-10%" y="-10%" width="120%" height="120%" primitiveUnits="objectBoundingBox"><feGaussianBlur stdDeviation=".012"/></filter></defs>';
  document.body.appendChild(s);
}

const strokes = (list, cls = 'ln') => list.map((d) => `<path class="${cls}" d="${d}"/>`).join('');

/** Species colour laid on paper at strength `a`, as one opaque colour: overlapping washes of moving parts never darken. */
function onPaper(hex, a) {
  // Slightly vivid: a touch more pigment than asked and saturation lifted 15 % (in HSL) before laying it on paper.
  const k = Math.min(1, a + 0.07);
  let [r, g, b] = [0, 1, 2].map((i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn, s0 = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn), s = Math.min(1, s0 * 1.15);
    const h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) / 6 : mx === g ? ((b - r) / d + 2) / 6 : ((r - g) / d + 4) / 6;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const hue = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    [r, g, b] = [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)];
  }
  const paper = [0xF2, 0xEE, 0xE4];
  return '#' + [r, g, b].map((v, i) => Math.round(v * 255 * k + paper[i] * (1 - k)).toString(16).padStart(2, '0')).join('');
}

/** Washes of the regions in rig group `grp` (and `extra`: the body repeats the wing's, so a raised wing leaves no paper hole). */
function washes(m, sp, grp, extra = null) {
  const parts = Object.entries(m.regions)
    .filter(([name, [g]]) => (g === grp || g === extra) && sp.c[name])
    .map(([name, [, d]]) => `<path class="wc" d="${d}" style="fill:${onPaper(sp.c[name], sp.a)}" fill-rule="evenodd"/>`);
  return parts.length ? `<g class="washes">${parts.join('')}</g>` : '';
}

function markup(sp, m, rig) {
  const g = m.groups, [sx, sy] = m.pivots.shoulder;
  const wing = `${washes(m, sp, 'wing')}${strokes(g.wing)}`;
  const pose = (name) => `<g class="w-${name}"><g transform="rotate(${rig.poses[name]} ${sx} ${sy})">${wing}</g></g>`;
  const fx = rig.flyRot ? m.pivots.rig : null;
  return `<g class="rig"><g class="flyer"${fx ? ` data-c="${fx[0]} ${fx[1]}"` : ''}>
<g class="tail">${washes(m, sp, 'tail')}${strokes(g.tail)}</g>
${strokes(g.legs)}
<g class="body">${washes(m, sp, 'body', rig.hover ? null : 'wing')}${strokes(g.body)}</g>
<g class="w-fold">${wing}</g>${pose('up')}${pose('mid')}${pose('down')}
<g class="head">${washes(m, sp, 'head')}${strokes(g.head)}${strokes(g.bill)}${strokes(g.eye, 'ln eye')}</g>
</g></g>`;
}

/**
 * Builds a bird rig element.
 * @param {keyof typeof SPECIES} key
 * @param {number} width nominal body width in px (the element is wider: room for bills and tails)
 * @returns {{el: HTMLElement, feet: {x: number, y: number}, rig: SVGGElement, head: SVGGElement, tail: SVGGElement,
 *  wings: Record<'fold'|'up'|'mid'|'down', SVGGElement>, pivot: {head: string, tail: string, rig: string},
 *  hover: boolean, setFlying: (on: boolean) => void}} feet: perch contact point inside the element, in px
 */
export function createBird(key, width) {
  ensureDefs();
  const sp = SPECIES[key];
  const m = MODELS[sp.model], rig = RIG[sp.model];
  const vw = m.w + PAD * 2, vh = m.h + PAD * 2;
  const W = width * (vw / rig.span), H = W * (vh / vw);
  // Pivots and feet in root user units (the drawing may be mirrored to face right).
  const gx = (x) => (m.mirror ? m.w - x : x);
  const pv = (p) => `${gx(p[0])} ${p[1]}`;
  const feet = { x: ((gx(m.feet[0]) + PAD) / vw) * W, y: ((m.feet[1] + PAD) / vh) * H };
  const el = document.createElement('div');
  el.className = 'decor-bird bird-' + key;
  el.style.width = W + 'px';
  el.style.height = H + 'px';
  el.style.marginLeft = -feet.x + 'px';
  el.style.marginTop = -feet.y + 'px';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${-PAD} ${-PAD} ${vw} ${vh}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const inner = markup(sp, m, rig);
  svg.innerHTML = m.mirror ? `<g transform="matrix(-1 0 0 1 ${m.w} 0)">${inner}</g>` : inner;
  el.appendChild(svg);
  const q = (c) => svg.querySelector(c);
  const flyer = q('.flyer');
  return {
    el, feet, rig: q('.rig'), head: q('.head'), tail: q('.tail'),
    wings: { fold: q('.w-fold'), up: q('.w-up'), mid: q('.w-mid'), down: q('.w-down') },
    pivot: { head: pv(m.pivots.head), tail: pv(m.pivots.tail), rig: pv(m.pivots.rig) },
    hover: !!rig.hover,
    headTurn: rig.headTurn ?? 1,
    setFlying(on) {
      if (!rig.flyRot) return;
      if (on) flyer.setAttribute('transform', `rotate(${rig.flyRot} ${flyer.dataset.c})`);
      else flyer.removeAttribute('transform');
    },
  };
}

/**
 * A butterfly from the owner's drawing, in the given wing colours. Flutters by squeezing the wings toward the body.
 * @param {number} width px
 * @param {{upper: string, lower: string}} colors
 * @returns {{el: HTMLElement, wings: SVGGElement, origin: string}}
 */
export function createButterfly(width, colors) {
  ensureDefs();
  const m = MODELS.borboleta;
  const vw = m.w + PAD * 2, vh = m.h + PAD * 2;
  const el = document.createElement('div');
  el.className = 'decor-bird decor-butterfly';
  el.style.width = width + 'px';
  el.style.height = width * (vh / vw) + 'px';
  el.style.marginLeft = -width / 2 + 'px';
  el.style.marginTop = -width * (vh / vw) / 2 + 'px';
  const sp = { a: 0.82, c: colors };
  el.innerHTML = `<svg viewBox="${-PAD} ${-PAD} ${vw} ${vh}" aria-hidden="true" focusable="false"><g class="wings">${washes(m, sp, 'wing')}${strokes(m.groups.wing)}</g>${strokes(m.groups.body)}</svg>`;
  return { el, wings: el.querySelector('.wings'), origin: `${m.feet[0]} ${m.feet[1]}` };
}
