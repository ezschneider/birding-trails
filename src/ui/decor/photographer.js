import { FRAME, RIG, HEAD, BODY, EYE_SHUT } from './photographer-paths.js';

/**
 * Hero illustration: the owner's own line tracing of himself photographing (photographer-paths.js), painted with
 * soft watercolour washes in the site palette, rendered like the landing birds' (photographer/wash-*.webp: regions flood-filled between his strokes, one image
 * per rig part) and animated: the lines draw in, then the camera is lowered from the eye and raised again in a loop.
 * Rig parts: .cam-rig (both arms, hands, lens, camera; pivot at the shoulder), .head (pivot at the neck), .body.
 */
export const PIVOT = { rig: '256 246', head: '318 196' };
const WASH = {
  rig: new URL('./photographer/wash-rig.webp', import.meta.url).href,
  head: new URL('./photographer/wash-head.webp', import.meta.url).href,
  body: new URL('./photographer/wash-body.webp', import.meta.url).href,
};
const SHUTTER = 'M226 97L229 90M232 99L238 93M236 104L244 102';

function part(cls, wash, paths, extra = '') {
  return `<g class="${cls}"><image class="solid" href="${wash}" width="${FRAME.w}" height="${FRAME.h}" preserveAspectRatio="none"/><image class="wash" href="${wash}" width="${FRAME.w}" height="${FRAME.h}" preserveAspectRatio="none"/>`
    + paths.map((d) => `<path class="ln" d="${d}"/>`).join('') + extra + '</g>';
}

/**
 * Builds the sketch element. With `pending` it stays hidden (.photographer.is-pending) until animatePhotographer()
 * draws it in, so the first paint never shows a finished drawing that is then erased.
 * @param {{pending?: boolean}} [o]
 * @returns {SVGSVGElement}
 */
export function buildPhotographer({ pending = false } = {}) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'photographer' + (pending ? ' is-pending' : ''));
  svg.setAttribute('viewBox', `0 0 ${FRAME.w} ${FRAME.h}`);
  svg.setAttribute('preserveAspectRatio', 'xMaxYMax meet');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs><filter id="hero-wash" x="-4%" y="-4%" width="108%" height="108%">
<feGaussianBlur stdDeviation=".8"/>
</filter><filter id="hero-solid" x="-2%" y="-2%" width="104%" height="104%">
<feComponentTransfer in="SourceAlpha" result="a"><feFuncA type="discrete" tableValues="0 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1"/></feComponentTransfer>
<feFlood flood-color="#F2EEE4"/><feComposite in2="a" operator="in"/>
</filter></defs>`
    // Strap edges where a strap crosses the arm or the shoulder: the washes stop on these, so they get a line too.
    + part('body', WASH.body, BODY, '<path class="ln" d="M377.7 217.3Q371.5 221 365.7 225.3"/><path class="ln" d="M253 238Q277 266 300 298"/>')
    // Closed eye = the owner's short stroke inside the glasses; the open eye is a pupil just left of its centre.
    + part('head', WASH.head, HEAD, `<path class="ln eye-shut" d="${EYE_SHUT}"/><circle class="eye-open" cx="265.6" cy="121.3" r="2"/>`)
    + part('cam-rig', WASH.rig, RIG, `<path class="ln shutter" d="${SHUTTER}"/>`);
  return svg;
}

/**
 * Animates a sketch built by buildPhotographer(): draws it in once, then loops — camera at the eye (two shutter
 * flicks), lowered to look with the naked eye, raised again.
 * @param {SVGSVGElement} svg
 * @param {any} gsap gsap with DrawSVGPlugin registered
 * @param {{onDrawn?: () => void}} [o] onDrawn fires when the lines are complete (the hero birds start then)
 * @returns {{pause: () => void, resume: () => void, dispose: () => void}}
 */
export function animatePhotographer(svg, gsap, { onDrawn } = {}) {
  const q = (s) => svg.querySelector(s);
  const rig = q('.cam-rig'), head = q('.head'), eye = q('.eye-open'), eyeShut = q('.eye-shut'), shutter = q('.shutter');
  let loop = null, paused = false;

  function buildLoop() {
    const tl = gsap.timeline({ repeat: -1, paused: true });
    const click = () => gsap.fromTo(shutter, { opacity: 0.9 }, { opacity: 0, duration: 0.35, ease: 'power1.out' });
    tl.call(click, null, 1.0)
      .call(click, null, 1.35)
      // Lower the camera and look with the naked eye.
      .to(rig, { rotation: -13, svgOrigin: PIVOT.rig, duration: 1.0, ease: 'power2.inOut' }, 2.4)
      .to(head, { rotation: -4, svgOrigin: PIVOT.head, duration: 1.0, ease: 'power2.inOut' }, 2.4)
      .set(eyeShut, { opacity: 0 }, 2.8)
      .to(eye, { opacity: 1, duration: 0.15 }, 2.8)
      .to(head, { rotation: -2, svgOrigin: PIVOT.head, duration: 0.55, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 3.9)
      // Raise it back to the eye.
      .to(rig, { rotation: 0, svgOrigin: PIVOT.rig, duration: 0.9, ease: 'power2.inOut' }, 5.5)
      .to(head, { rotation: 0, svgOrigin: PIVOT.head, duration: 0.9, ease: 'power2.inOut' }, 5.5)
      .to(eye, { opacity: 0, duration: 0.1 }, 6.0)
      .set(eyeShut, { opacity: 1 }, 6.1)
      .to({}, { duration: 1.4 }, 6.4);
    return tl;
  }

  const lines = svg.querySelectorAll('.ln:not(.shutter)');
  const washes = svg.querySelectorAll('.wash');
  gsap.set([eye, shutter], { opacity: 0 });
  gsap.set(lines, { drawSVG: '0%' });
  gsap.set(washes, { opacity: 0 });
  svg.classList.remove('is-pending');
  const intro = gsap.timeline({ onComplete: () => { loop = buildLoop(); if (!paused) loop.play(); } })
    .to(lines, { drawSVG: '100%', duration: 0.9, ease: 'power1.inOut', stagger: { amount: 1.3 } }, 0)
    .call(() => onDrawn?.(), null, 1.6)
    .to(washes, { opacity: 1, duration: 1.1, ease: 'sine.out', stagger: 0.25 }, 1.4);

  return {
    pause() { paused = true; intro.pause(); loop?.pause(); },
    resume() { paused = false; if (intro.progress() < 1) intro.resume(); loop?.resume(); },
    dispose() { intro.kill(); loop?.kill(); },
  };
}
