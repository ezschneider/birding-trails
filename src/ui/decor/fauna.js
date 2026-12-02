import { ANIMALS } from './animal-models.js';

/**
 * The other Atlantic Forest animals, from the owner's own line drawings (animal-models.js): ink strokes with soft
 * species washes under them, a small rig (head, tail, body) and a gentle idle motion per animal. Used around the
 * landing: a duck on the hero pond, critters on the side boughs, and a strip of ground at the foot of the page.
 */

// Species colours by region (laid on paper at strength a, see onPaper) and which way the drawing faces.
export const FAUNA = {
  // The reference's ducks: warm brown with an orange bill (marreca-ananaí and irerê keys, two close browns).
  ananai: { model: 'pato', faces: 1, a: 0.86, c: { head: '#CDB89C', crown: '#5B4434', bill: '#C43A2A', nail: '#3A2A22', breast: '#9A5C3C', body: '#A87A58', wing: '#5E4A3A', speculum: '#2F7F86', specEdge: '#F3EFE4', tail: '#3A302A' } },
  irere: { model: 'pato', faces: 1, a: 0.86, c: { head: '#262220', whiteFace: '#F4F0E6', nape: '#262220', foreBreast: '#8C4528', bill: '#2E2B2A', billBand: '#6F8796', body: '#D6C09A', wing: '#4A3A2E', tail: '#2A2522' } },
  // Sagui-de-tufos-brancos (Callithrix jacchus): white ear tufts, grey body, banded tail.
  mico: { model: 'mico', faces: 1, a: 0.86, c: { tufts: '#F2EEE4', head: '#3A2F28', lowerFace: '#6E5A48', blaze: '#F2EEE4', body: '#8F8679', backBands: '#4E4840', tail: '#C9C1B2', band: '#4B443C' } },
  // Orange frog, as in the reference.
  perereca: { model: 'perereca', faces: -1, a: 0.92, c: { thigh: '#E37428', body: '#D6651F', throat: '#F3CF7E', canthal: '#8A3A18', feet: '#F09048' } },
  // Preguiça-de-três-dedos (Bradypus variegatus): pale face, grey-brown fur.
  preguica: { model: 'preguica', faces: 1, a: 0.86, c: { hood: '#6E5640', head: '#ECE2C8', eyeL: '#3B2E24', eyeR: '#3B2E24', nose: '#3A2E24', body: '#A08C70' } },
  quati: { model: 'quati', faces: -1, a: 0.86, c: { body: '#A8663A', head: '#A8663A', snoutTop: '#3D3028', muzzle: '#E9D8B4', mask: '#3D3028', brow: '#EFE4C8', ear: '#4A3A2E', throat: '#D9B48A', legs: '#5A3E2C', tail: '#D9B48A', ring: '#5A4232' } },
  // Tatu-galinha (Dasypus novemcinctus).
  tatu: { model: 'tatu', faces: -1, a: 0.86, c: { shell: '#B8987A', bandA: '#A88A6C', bandB: '#C0A386', head: '#C9A48A', ears: '#B38A72', body: '#E3C9B0' } },
  // Teiú (Salvator merianae): dark with gold spots along the back and gold tail bands (invisible regions).
  teiu: { model: 'teiu', faces: -1, a: 0.82, c: { head: '#3A3631', body: '#33302B', tail: '#33302B', spots: '#D9A23A', band: '#D9A23A' } },
  // Veado-catingueiro (Mazama gouazoubira): warm brown, pale belly.
  veado: { model: 'veado', faces: 1, a: 0.86, c: { antler: '#CDB990', head: '#A57E5A', body: '#A57E5A', belly: '#F1E6CF', throat: '#EFE2C6', legs: '#7A5638', hooves: '#3A2E26', muzzle: '#E8D8BC', nose: '#2B2420' } },
};

const NS = 'http://www.w3.org/2000/svg';
const PAD = 4;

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

function washes(m, sp, grp) {
  const parts = Object.entries(m.regions)
    .filter(([name, [g, d]]) => g === grp && d && sp.c[name])
    .map(([name, [, d]]) => `<path class="wc" d="${d}" style="fill:${onPaper(sp.c[name], sp.a)}" fill-rule="evenodd"/>`);
  return parts.length ? `<g class="washes">${parts.join('')}</g>` : '';
}
const strokes = (list) => list.map((d) => `<path class="ln" d="${d}"/>`).join('');

/**
 * Builds one animal element. The element is positioned by its contact point (feet; for the sloth, its hands).
 * @param {keyof typeof FAUNA} key
 * @param {number} height drawing height in px
 * @returns {{el: HTMLElement, svg: SVGSVGElement, rig: SVGGElement, head: SVGGElement, tail: SVGGElement,
 *  branch: SVGPathElement|null, pivot: {head: string, tail: string, rig: string}, faces: number, size: {w: number, h: number},
 *  feet: {x: number, y: number}}}
 */
export function createAnimal(key, height) {
  const sp = FAUNA[key], m = ANIMALS[sp.model];
  const vw = m.w + PAD * 2, vh = m.h + PAD * 2;
  const H = height * (vh / m.h), W = H * (vw / vh);
  const feet = { x: ((m.feet[0] + PAD) / vw) * W, y: ((m.feet[1] + PAD) / vh) * H };
  const el = document.createElement('div');
  el.className = 'decor-bird decor-animal animal-' + key;
  el.style.width = W + 'px';
  el.style.height = H + 'px';
  el.style.marginLeft = -feet.x + 'px';
  el.style.marginTop = -feet.y + 'px';
  el.style.transformOrigin = `${feet.x}px ${feet.y}px`; // flips and squashes keep the feet in place
  const g = m.groups;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `${-PAD} ${-PAD} ${vw} ${vh}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = `${m.extra?.branch ? `<path class="br-own" d="${m.extra.branch}"/>` : ''}<g class="rig">
<g class="tail">${washes(m, sp, 'tail')}${strokes(g.tail)}</g>
<g class="body">${washes(m, sp, 'body')}${strokes(g.body)}</g>
<g class="head">${washes(m, sp, 'head')}${strokes(g.head)}</g></g>`;
  el.appendChild(svg);
  const pv = (p) => `${p[0]} ${p[1]}`;
  return {
    el, svg, rig: svg.querySelector('.rig'), head: svg.querySelector('.head'), tail: svg.querySelector('.tail'),
    branch: svg.querySelector('.br-own'),
    pivot: { head: pv(m.pivots.head), tail: pv(m.pivots.tail), rig: pv(m.pivots.rig) },
    faces: sp.faces, size: { w: W, h: H }, feet,
  };
}

/**
 * Idle motion for an animal (small, slow, never travelling far). Returns a controller; everything is paused until
 * `play()`, so callers can run it only while the animal is on screen.
 * @param {typeof import('gsap').default} gsap
 * @param {ReturnType<typeof createAnimal>} a
 * @param {'swim'|'perch'|'frog'|'hang'|'graze'|'sniff'|'bask'} kind
 * @param {{range?: number}} [o] swim: how far the duck drifts each way (px)
 */
export function idleAnimal(gsap, a, kind, o = {}) {
  const tweens = [];
  const loop = (t) => { t.pause(); tweens.push(t); return t; };
  const R = () => Math.random();
  // A head turn every few seconds, in a random direction (small: the neck is part of the body drawing).
  const glance = (deg, every = 3.5) => {
    const tl = gsap.timeline({ repeat: -1, repeatDelay: every * 0.4 });
    for (let k = 0; k < 4; k++) {
      tl.to(a.head, { rotation: (R() < 0.5 ? -1 : 1) * deg * (0.6 + R() * 0.4), svgOrigin: a.pivot.head, duration: 0.45, ease: 'sine.inOut' }, `+=${every * (0.5 + R())}`)
        .to(a.head, { rotation: 0, svgOrigin: a.pivot.head, duration: 0.55, ease: 'sine.inOut' }, `+=${0.6 + R() * 1.2}`);
    }
    return loop(tl);
  };
  const sway = (target, deg, dur, origin) => loop(gsap.fromTo(target, { rotation: -deg }, { rotation: deg, svgOrigin: origin, duration: dur, ease: 'sine.inOut', yoyo: true, repeat: -1 }));

  if (kind === 'swim') {
    // Drifts across the pond, turning at each end; bobs; now and then dips its head to feed.
    const r = o.range ?? 60;
    const face = (d) => gsap.to(a.el, { scaleX: d * a.faces, duration: 0.35, ease: 'sine.inOut' });
    gsap.set(a.el, { scaleX: a.faces });
    loop(gsap.timeline({ repeat: -1 })
      .to(a.el, { x: r, duration: 7, ease: 'sine.inOut' })
      .add(() => face(-1)).to({}, { duration: 1.2 })
      .to(a.el, { x: -r, duration: 9, ease: 'sine.inOut' })
      .add(() => face(1)).to({}, { duration: 1.2 })
      .to(a.el, { x: 0, duration: 4, ease: 'sine.inOut' }));
    loop(gsap.to(a.rig, { y: -1.5, duration: 1.1, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    loop(gsap.timeline({ repeat: -1, repeatDelay: 5 })
      .to(a.head, { rotation: 32, svgOrigin: a.pivot.head, duration: 0.5, ease: 'power2.in' }, 3)
      .to(a.head, { rotation: 26, svgOrigin: a.pivot.head, duration: 0.25, yoyo: true, repeat: 3, ease: 'sine.inOut' })
      .to(a.head, { rotation: 0, svgOrigin: a.pivot.head, duration: 0.6, ease: 'power2.out' }));
    loop(gsap.to(a.tail, { rotation: -8, svgOrigin: a.pivot.tail, duration: 0.12, yoyo: true, repeat: 3, repeatDelay: 0.02, ease: 'sine.inOut', delay: 2 })).repeat(-1).repeatDelay(6);
  } else if (kind === 'perch') {
    sway(a.tail, 5, 2.6, a.pivot.tail);
    glance(14, 2.8);
  } else if (kind === 'frog') {
    // Breathes (throat and flank), and every few seconds a little hop on the spot.
    loop(gsap.to(a.rig, { scaleY: 1.035, scaleX: 0.99, svgOrigin: a.pivot.rig, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
    loop(gsap.timeline({ repeat: -1, repeatDelay: 6 })
      .to(a.svg, { scaleY: 0.86, scaleX: 1.08, transformOrigin: '50% 100%', duration: 0.14, ease: 'power2.out' }, 2)
      .to(a.svg, { y: -16, scaleY: 1.06, scaleX: 0.96, duration: 0.22, ease: 'power2.out' })
      .to(a.svg, { y: 0, scaleY: 1, scaleX: 1, duration: 0.24, ease: 'power2.in' })
      .to(a.svg, { scaleY: 0.92, scaleX: 1.05, duration: 0.08 })
      .to(a.svg, { scaleY: 1, scaleX: 1, duration: 0.35, ease: 'elastic.out(1, 0.5)' }));
  } else if (kind === 'hang') {
    sway(a.rig, 2.2, 3.6, a.pivot.rig);
    sway(a.head, 7, 4.8, a.pivot.head);
  } else if (kind === 'graze') {
    glance(6, 3);
    loop(gsap.timeline({ repeat: -1, repeatDelay: 4.5 })
      .to(a.tail, { rotation: -14, svgOrigin: a.pivot.tail, duration: 0.1, yoyo: true, repeat: 5, ease: 'sine.inOut' }, 1.5));
  } else if (kind === 'sniff') {
    // Nose down and up in quick sniffs, tail swaying; now and then it turns round.
    sway(a.tail, 4, 2.2, a.pivot.tail);
    loop(gsap.timeline({ repeat: -1, repeatDelay: 2.5 })
      .to(a.head, { rotation: a.faces * -7, svgOrigin: a.pivot.head, duration: 0.12, yoyo: true, repeat: 5, ease: 'sine.inOut' }, 1)
      .to(a.head, { rotation: a.faces * 5, svgOrigin: a.pivot.head, duration: 0.5, ease: 'sine.inOut' }, '+=0.8')
      .to(a.head, { rotation: 0, svgOrigin: a.pivot.head, duration: 0.5, ease: 'sine.inOut' }, '+=1'));
  } else if (kind === 'bask') {
    sway(a.tail, 2, 3.4, a.pivot.tail);
    loop(gsap.timeline({ repeat: -1, repeatDelay: 5 })
      .to(a.head, { rotation: a.faces * 6, svgOrigin: a.pivot.head, duration: 0.8, ease: 'sine.inOut' }, 2)
      .to(a.head, { rotation: 0, svgOrigin: a.pivot.head, duration: 0.9, ease: 'sine.inOut' }, '+=1.6'));
  }
  return {
    play() { for (const t of tweens) t.play(); },
    pause() { for (const t of tweens) t.pause(); },
    kill() { for (const t of tweens) t.kill(); },
  };
}
