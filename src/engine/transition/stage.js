/**
 * The full-screen "map cover" shown while a trail loads and while the dive starts: the topo image (with the trail line
 * and station dots of the card's SVG overlay) on paper, a thin mono progress line at the bottom (never a spinner).
 * It carries the shared `view-transition-name: trail-map`, so the card's map morphs into it.
 * Styles are injected by this module (it must not depend on the landing page CSS).
 */

const STYLE_ID = 'map-stage-style';
const CSS = `
.map-stage { position: fixed; inset: 0; z-index: 30; overflow: hidden; background: var(--paper, #F2EEE4); view-transition-name: trail-map; }
.map-stage[hidden] { display: none; }
.map-stage .stage-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.map-stage .stage-svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.map-stage .map-trail { fill: none; stroke: var(--ink, #16201A); stroke-width: 2; stroke-dasharray: 7 6; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.map-stage .map-station { fill: var(--saira, #1F8A86); stroke: var(--paper, #F2EEE4); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.map-stage .stage-progress { position: absolute; left: 50%; bottom: 7vh; width: min(280px, 60vw); transform: translateX(-50%); opacity: 0; transition: opacity .4s; text-align: center;
  font: 400 .8125rem/1.4 var(--font-data, "Courier Prime", "Courier New", monospace); color: var(--graphite, #5B625C); }
.map-stage .stage-progress.on { opacity: 1; }
.map-stage .stage-progress i { display: block; height: 1px; margin-top: 8px; background: var(--contour, #B9B29F); position: relative; overflow: hidden; }
.map-stage .stage-progress i::after { content: ""; position: absolute; inset: 0 auto 0 0; width: 34%; background: var(--ink, #16201A); animation: stage-run 1.4s cubic-bezier(.5,0,.5,1) infinite; }
@keyframes stage-run { from { transform: translateX(-100%); } to { transform: translateX(300%); } }
@media (prefers-reduced-motion: reduce) { .map-stage .stage-progress i::after { animation: none; width: 100%; opacity: .5; } }
body.map-diving :is(.g-hud, .g-hint, .touch-layer, .g-toast) { opacity: 0 !important; pointer-events: none !important; }
::view-transition-group(trail-map) { animation-duration: .5s; animation-timing-function: cubic-bezier(.2,.7,.1,1); }
::view-transition-old(trail-map), ::view-transition-new(trail-map) { width: 100%; height: 100%; object-fit: cover; }
::view-transition-old(root), ::view-transition-new(root) { animation-duration: .35s; }
`;

/** Injects the stage / view-transition CSS (idempotent). */
export function ensureMapStageStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

/**
 * @param {HTMLElement} root
 * @param {{src?: string, plate?: Element|null, data?: {viewBox: string, path: string, stations?: {x:number,y:number}[]}, label?: string}} [o]
 *   src: topo image URL; plate: the card's `.map-plate` (its image URL and SVG overlay are copied so the first frame equals
 *   the card); data: `topo-path.json` content, used when there is no plate; label: progress text
 * @returns {{
 *   el: HTMLElement,
 *   ready: Promise<void>,
 *   setCover: (opacity: number) => void,
 *   setOverlay: (opacity: number) => void,
 *   showProgress: () => void,
 *   hideProgress: () => void,
 *   fromRect: (rect: DOMRect, ms?: number) => Promise<void>,
 *   dispose: () => void
 * }} `setCover(o)`: 1 = opaque map, 0 = removed from layout (the canvas shows through); `fromRect`: FLIP fallback that
 *   grows the stage from a card rectangle to full screen
 */
export function createMapStage(root, o = {}) {
  ensureMapStageStyle();
  const el = document.createElement('figure');
  el.className = 'map-stage';
  el.style.margin = '0';
  const img = document.createElement('img');
  img.className = 'stage-img';
  img.alt = '';
  img.decoding = 'sync';
  const plateImg = o.plate?.querySelector('img');
  const src = o.src ?? plateImg?.currentSrc ?? plateImg?.src ?? '';
  if (src) img.src = src;
  el.appendChild(img);
  const plateSvg = o.plate?.querySelector('svg');
  if (plateSvg && plateSvg.getAttribute('viewBox')) {
    const svg = plateSvg.cloneNode(true);
    svg.setAttribute('class', 'stage-svg');
    el.appendChild(svg);
  }
  else if (o.data?.viewBox && o.data.path) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'stage-svg');
    svg.setAttribute('viewBox', o.data.viewBox);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('class', 'map-trail');
    path.setAttribute('d', o.data.path);
    svg.appendChild(path);
    for (const st of o.data.stations ?? []) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('class', 'map-station');
      c.setAttribute('cx', st.x); c.setAttribute('cy', st.y); c.setAttribute('r', '5');
      svg.appendChild(c);
    }
    el.appendChild(svg);
  }
  const prog = document.createElement('div');
  prog.className = 'stage-progress';
  prog.setAttribute('role', 'status');
  prog.innerHTML = '<span></span><i></i>';
  prog.firstChild.textContent = o.label ?? '';
  el.appendChild(prog);
  root.appendChild(el);
  const ready = src ? img.decode().catch(() => {}) : Promise.resolve();

  let cover = 1, overlay = 1;
  const svgEl = () => el.querySelector('.stage-svg');
  const refresh = () => { el.hidden = cover <= 0.001 && (overlay <= 0.001 || !svgEl()); el.style.background = cover >= 0.999 ? '' : 'transparent'; };
  return {
    el,
    ready,
    setCover(c) {
      if (c === cover) return;
      cover = c;
      img.style.opacity = String(c);
      el.style.pointerEvents = 'none';
      refresh();
    },
    /** Opacity of the trail line and station dots (they can outlive the image while the canvas takes over). */
    setOverlay(c) {
      if (c === overlay) return;
      overlay = c;
      const svg = svgEl();
      if (svg) svg.style.opacity = String(c);
      refresh();
    },
    showProgress() { prog.classList.add('on'); },
    hideProgress() { prog.classList.remove('on'); },
    fromRect(rect, ms = 500) {
      el.style.viewTransitionName = 'none';
      const anim = el.animate([
        { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', inset: 'auto' },
        { left: '0px', top: '0px', width: '100vw', height: '100vh', inset: 'auto' },
      ], { duration: ms, easing: 'cubic-bezier(.2,.7,.1,1)' });
      return anim.finished.then(() => { el.style.viewTransitionName = ''; }, () => {});
    },
    dispose() { el.remove(); },
  };
}

/**
 * Runs `update` (DOM swap) inside a View Transition that morphs the named `trail-map` element, or plainly when the API
 * is unavailable or motion is reduced. Resolves when the animation has finished.
 * @param {() => void|Promise<void>} update
 * @param {boolean} [reduced=false]
 * @returns {Promise<void>}
 */
export async function withMapTransition(update, reduced = false) {
  if (reduced || typeof document.startViewTransition !== 'function') { await update(); return; }
  const vt = document.startViewTransition(update);
  try { await vt.finished; } catch { /* skipped transition: the DOM is already updated */ }
}
