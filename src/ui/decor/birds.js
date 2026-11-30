/**
 * Ink bird rigs for real Atlantic Forest species, drawn in code on a 100 x 80 grid, facing right, feet at (46, 72).
 * Each rig has: tail, body, legs, a folded wing, three flight wing poses (up / mid / down) and a head (with bill and eye).
 * Pivots (SVG user units): head (60, 32), tail (30, 50), squash (46, 72).
 */
export const FEET = { x: 46, y: 72 };
export const PIVOT = { head: '60 32', tail: '30 50', rig: '46 72' };

/** Shared defaults; each species overrides the shapes that make its silhouette. */
const BASE = {
  body: 'M24 52C22 40 32 30 46 30C58 30 66 38 64 48C62 58 52 66 40 66C32 66 26 60 24 52Z',
  head: 'M50 28C50 20 57 16 64 17C71 18 74 25 72 31C70 37 62 40 56 38C51 36 50 32 50 28Z',
  bill: 'M72 27L83 30L72 34Z',
  eye: [65, 25.5, 1.6],
  tail: 'M27 50L5 62L8 67L31 58Z',
  legs: 'M44 66V72M50 66V71',
  fold: 'M34 46C42 55 53 57 60 52',
  wings: {
    up: 'M46 40C40 22 30 10 14 6C20 18 26 30 40 46Z',
    mid: 'M46 40C36 36 22 34 8 38C22 44 34 48 44 48Z',
    down: 'M46 42C40 54 32 64 20 72C34 68 46 60 52 50Z',
  },
  extras: '',
};

export const SPECIES = {
  // Saíra-sete-cores (Tangara seledon): small, round, short conical bill.
  saira: { ...BASE, extras: '<path d="M52 26C57 24 62 26 64 30" class="hl"/>' },
  // Sabiá-laranjeira (Turdus rufiventris): upright thrush, longer legs and tail, slim bill, pale breast patch.
  sabia: {
    ...BASE,
    body: 'M26 56C24 42 33 29 46 27C56 26 63 33 63 44C63 56 55 64 43 64C34 64 28 62 26 56Z',
    head: 'M51 26C51 19 57 15 63 15C70 16 73 22 72 28C70 33 63 36 57 35C53 33 51 30 51 26Z',
    bill: 'M72 23L85 25L72 28Z',
    eye: [64, 23, 1.5],
    tail: 'M28 54L2 69L6 74L33 61Z',
    legs: 'M43 63L42 72M49 62L49 71',
    fold: 'M34 44C41 53 52 55 58 49',
    extras: '<path d="M52 36C60 36 62 44 58 52C54 58 46 60 42 58C46 52 48 44 52 36Z" class="belly"/>',
  },
  // Beija-flor (hummingbird): tiny body, very long straight bill, forked tail, big wings.
  beija: {
    ...BASE,
    body: 'M36 60C35 52 43 47 51 48C58 49 61 55 58 61C54 67 43 68 39 65Z',
    head: 'M52 44C52 38 57 34 62 35C67 36 69 41 67 46C65 50 59 51 55 49C53 48 52 46 52 44Z',
    bill: 'M68 41L97 34L68 45Z',
    eye: [62, 41, 1.3],
    tail: 'M38 64L18 75L25 77L33 70L37 78L44 67Z',
    legs: 'M46 67V72M51 66V71',
    fold: 'M38 58C44 63 52 64 57 59',
    wings: {
      up: 'M47 52C42 32 32 16 14 8C20 24 28 40 42 58Z',
      mid: 'M47 52C38 46 24 42 6 44C22 54 36 60 46 60Z',
      down: 'M48 55C44 66 38 74 28 80C40 76 50 70 54 62Z',
    },
  },
  // Tucano-de-bico-verde (Ramphastos dicolorus): big round body, huge bill, long tail.
  tucano: {
    ...BASE,
    body: 'M22 52C20 38 31 26 45 26C58 26 66 34 64 47C62 60 52 68 40 68C30 68 24 62 22 52Z',
    head: 'M50 22C50 14 56 10 62 11C68 12 71 18 70 25C68 31 61 34 56 33C52 31 50 27 50 22Z',
    bill: 'M66 15C80 10 96 14 99 25C96 31 82 32 68 30Z',
    eye: [62, 19, 1.7],
    tail: 'M25 52L1 66L5 72L30 60Z',
    legs: 'M43 68V72M50 67V71',
    fold: 'M32 44C41 55 53 57 61 50',
    extras: '<path d="M70 24C80 21 90 22 96 25" class="hl"/>',
  },
};

const NS = 'http://www.w3.org/2000/svg';

/**
 * Builds a bird rig element. Class hooks: .rig .tail .head .w-fold .w-up .w-mid .w-down. Colour is set in CSS (ink).
 * @param {keyof typeof SPECIES} key
 * @param {number} width rendered width in px (height is 0.8 x width); feet sit on the element's (0, 0) corner via margins
 * @returns {{el: HTMLElement, rig: SVGGElement, head: SVGGElement, tail: SVGGElement, wings: Record<'fold'|'up'|'mid'|'down', SVGGElement>}}
 */
export function createBird(key, width) {
  const s = SPECIES[key];
  const el = document.createElement('div');
  el.className = 'decor-bird bird-' + key;
  const h = width * 0.8;
  el.style.width = width + 'px';
  el.style.height = h + 'px';
  el.style.marginLeft = -FEET.x / 100 * width + 'px';
  el.style.marginTop = -FEET.y / 80 * h + 'px';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 80');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = `<g class="rig">
<g class="tail"><path d="${s.tail}"/></g>
<path class="legs" d="${s.legs}"/>
<path class="body" d="${s.body}"/>${s.extras}
<g class="w-fold"><path class="line" d="${s.fold}"/></g>
<g class="w-up"><path d="${s.wings.up}"/></g><g class="w-mid"><path d="${s.wings.mid}"/></g><g class="w-down"><path d="${s.wings.down}"/></g>
<g class="head"><path d="${s.head}"/><path d="${s.bill}"/><circle class="eye" cx="${s.eye[0]}" cy="${s.eye[1]}" r="${s.eye[2]}"/></g>
</g>`;
  el.appendChild(svg);
  const q = (c) => svg.querySelector(c);
  return {
    el, rig: q('.rig'), head: q('.head'), tail: q('.tail'),
    wings: { fold: q('.w-fold'), up: q('.w-up'), mid: q('.w-mid'), down: q('.w-down') },
  };
}
