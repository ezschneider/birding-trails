/**
 * Ink bird rigs for real Atlantic Forest species, drawn in code on a 100 x 80 grid, facing right, feet at (46, 72).
 * Each rig has: tail, body, legs, a folded wing, three flight wing poses (up / mid / down) and a head (with bill and eye).
 * Pivots (SVG user units): head (60, 32), tail (30, 50), squash (46, 72).
 * Species differ in proportions on purpose so each reads at ~60 px: plump tanager with a stubby bill, slim upright thrush
 * with a long tail, tiny hummingbird with a needle bill, big-billed toucan.
 */
export const FEET = { x: 46, y: 72 };
export const PIVOT = { head: '60 32', tail: '30 50', rig: '46 72' };

const WINGS = {
  up: 'M46 40C40 22 30 10 14 6C20 18 26 30 40 46Z',
  mid: 'M46 40C36 36 22 34 8 38C22 44 34 48 44 48Z',
  down: 'M46 42C40 54 32 64 20 72C34 68 46 60 52 50Z',
};

export const SPECIES = {
  // Saíra-sete-cores (Tangara seledon): plump, round head, short stout conical bill, medium tail, turquoise head.
  saira: {
    body: 'M28 46C28 33 39 26 52 27C64 28 72 37 70 49C68 60 58 67 46 66C35 65 28 57 28 46Z',
    head: 'M53 29C53 21 59 16 66 17C73 18 77 24 76 31C75 38 69 42 62 41C56 40 53 35 53 29Z',
    bill: 'M75 25L88 31L75 37Z',
    eye: [67.5, 26.5, 2],
    tail: 'M32 52L6 62L9 68L38 62Z',
    legs: 'M46 65V72M54 64V71',
    fold: 'M40 40C49 38 58 43 62 53M38 49C45 49 52 53 56 61',
    wash: true,
    wings: WINGS,
  },
  // Sabiá-laranjeira (Turdus rufiventris): slim, upright, small head, thin straight bill, long tail, long legs, pale breast.
  sabia: {
    body: 'M36 50C34 34 40 20 50 16C60 14 68 24 67 38C66 52 58 60 50 60C42 60 37 56 36 50Z',
    head: 'M50 17C50 10 55 6 61 6C67 7 70 12 69 18C68 23 63 26 58 25C53 24 50 21 50 17Z',
    bill: 'M69 12L90 14L69 17.500Z',
    eye: [62.5, 12.5, 1.8],
    tail: 'M40 52L12 74L17 79L47 60Z',
    legs: 'M45 59L44 72M52 59L53 71M40.500 72H48M49 71H57',
    fold: 'M42 32C52 30 61 37 62 47',
    extras: '<path d="M50 34C62 32 66 44 62 54C58 59 51 59 47 55C45 48 46 40 50 34Z" class="belly"/>',
    wings: WINGS,
  },
  // Beija-flor: tiny body, needle bill as long as the body, forked tail, big wing arcs.
  beija: {
    body: 'M38 58C36 50 42 44 50 44C58 44 62 50 60 57C58 64 50 68 44 66C40 64 38 62 38 58Z',
    head: 'M53 42C53 37 57 34 61 34C66 34 69 38 67 43C65 47 60 48 57 47C54 46 53 44 53 42Z',
    bill: 'M67 39L99 31L99 32.600L67 42Z',
    eye: [62.5, 38.5, 1.5],
    tail: 'M40 62L20 78L26 79L36 71L38 80L45 67Z',
    legs: 'M46 66V72M51 65V71',
    fold: 'M40 54C46 58 54 59 58 55',
    wings: {
      up: 'M48 48C44 28 36 12 18 4C20 18 28 36 42 54Z',
      mid: 'M48 48C38 42 24 38 6 40C22 52 36 58 46 56Z',
      down: 'M50 52C46 64 40 72 30 78C42 74 52 68 56 60Z',
    },
    arcs: {
      up: 'M48 48C45 30 38 14 22 2',
      mid: 'M48 48C38 41 22 36 4 38',
      down: 'M50 52C47 66 42 74 32 80',
    },
  },
  // Tucano-de-bico-verde (Ramphastos dicolorus): big round body, huge curved bill, long tail.
  tucano: {
    body: 'M22 52C20 38 31 26 45 26C58 26 66 34 64 47C62 60 52 68 40 68C30 68 24 62 22 52Z',
    head: 'M50 22C50 14 56 10 62 11C68 12 71 18 70 25C68 31 61 34 56 33C52 31 50 27 50 22Z',
    bill: 'M66 15C80 10 96 14 99 25C96 31 82 32 68 30Z',
    eye: [62, 19, 1.7],
    tail: 'M25 52L1 66L5 72L30 60Z',
    legs: 'M43 68V72M50 67V71',
    fold: 'M32 44C41 55 53 57 61 50',
    extras: '<path d="M70 24C80 21 90 22 96 25" class="hl"/>',
    wings: WINGS,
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
  const wing = (pose) => `<g class="w-${pose}"><path d="${s.wings[pose]}"/>${s.arcs ? `<path class="arc" d="${s.arcs[pose]}"/>` : ''}</g>`;
  svg.innerHTML = `<g class="rig">
<g class="tail"><path d="${s.tail}"/></g>
<path class="legs" d="${s.legs}"/>
<path class="body" d="${s.body}"/>${s.extras ?? ''}
<g class="w-fold"><path class="line" d="${s.fold}"/></g>
${wing('up')}${wing('mid')}${wing('down')}
<g class="head"><path d="${s.head}"/>${s.wash ? `<path class="wash" d="${s.head}"/>` : ''}<path d="${s.bill}"/><circle class="eye" cx="${s.eye[0]}" cy="${s.eye[1]}" r="${s.eye[2]}"/></g>
</g>`;
  el.appendChild(svg);
  const q = (c) => svg.querySelector(c);
  return {
    el, rig: q('.rig'), head: q('.head'), tail: q('.tail'),
    wings: { fold: q('.w-fold'), up: q('.w-up'), mid: q('.w-mid'), down: q('.w-down') },
  };
}
