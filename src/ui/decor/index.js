import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { growBranch, mulberry32 } from './branches.js';
import { createBird, createButterfly } from './birds.js';
import { createAnimal, idleAnimal } from './fauna.js';
import { heroLand as heroLand_, heroBoughs, heroUnit, heroStage, HUMMER } from './hero-land.js';
import { buildPhotographer, animatePhotographer } from './photographer.js';
import { buildAboutSketch } from './about-sketch.js';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, MotionPathPlugin);

const NS = 'http://www.w3.org/2000/svg';
const LEAF = 'M0 0C3 -5 10 -5 15 0C10 5 3 5 0 0Z';
const FLY_IN_AT = 0.28;   // branch progress at which the section's bird starts its flight
const FLY_AWAY_AT = 0.18; // progress below which a bird leaves (scrolling back up)
const POSES = ['mid', 'up', 'mid', 'down'];
const FLAP_STEP = 0.07;

function svgEl(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

/**
 * Scroll decoration for the landing page: Lenis smooth scrolling, ink branches that grow in the side gutters
 * (DrawSVG scrubbed to scroll) and one Atlantic Forest bird per section that flies in along a path and lands on a
 * branch tip. Only transforms and opacity are animated. Debug: `#/?decorProgress=<0..1>` freezes everything at that
 * progress; `window.__decorSeek(p)` does the same at runtime.
 * @param {{page: HTMLElement, hero: HTMLElement, main: HTMLElement, getSections: () => {el: HTMLElement, species: string, side: 'left'|'right'}[]}} o
 * @returns {{refresh: () => void, scrollTo: (el: HTMLElement) => boolean, pause: () => void, resume: () => void, dispose: () => void}}
 */
export function createDecor({ page, hero, main, getSections }) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dbg = /[?&]decorProgress=([\d.]+)/.exec(window.location.hash);
  const frozen = !!dbg;
  const animated = !reduced && !frozen;

  const layer = document.createElement('div');
  layer.className = 'decor';
  layer.setAttribute('aria-hidden', 'true');
  const fliers = document.createElement('div');
  fliers.className = 'decor-fliers';
  fliers.setAttribute('aria-hidden', 'true');
  page.append(layer, fliers);

  const lenisTick = (time) => lenis.raf(time * 1000);
  let lenis = null;
  if (animated) {
    lenis = new Lenis({ lerp: 0.1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(lenisTick);
    gsap.ticker.lagSmoothing(0);
  }

  // Hero: the owner's sketch (drawn in once, then the camera loop runs only while the hero is on screen) and ink
  // branches around the screen where birds land once the drawing is done.
  const art = hero.querySelector('.hero-art');
  const sketch = art ? buildPhotographer({ pending: animated }) : null;
  if (sketch) art.appendChild(sketch);
  const heroLayer = svgEl('svg', { class: 'hero-decor', 'aria-hidden': 'true' });
  const heroFliers = document.createElement('div');
  heroFliers.className = 'hero-fliers';
  heroFliers.setAttribute('aria-hidden', 'true');
  // The painted landscape sits behind the boughs and the sketch (hero-land.js).
  const heroLand = svgEl('svg', { class: 'hero-land', 'aria-hidden': 'true' });
  hero.prepend(heroLand, heroLayer);
  hero.append(heroFliers);
  let heroCtx = null, heroBirds = [], heroDrawn = !animated;
  let sketchAnim = null, heroIo = null;
  // Idle motion of the hero landscape's animals runs only while the hero is on screen.
  let heroCritters = [], heroVisible = true;
  if (sketch && animated) {
    sketchAnim = animatePhotographer(sketch, gsap, { onDrawn: () => { heroDrawn = true; heroBirds.forEach((b, i) => b.arrive(i)); } });
    heroIo = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) sketchAnim.resume(); else sketchAnim.pause();
      for (const b of heroBirds) b.setActive(e.isIntersecting);
      heroVisible = e.isIntersecting;
      for (const c of heroCritters) (heroVisible ? c.play() : c.pause());
    });
    heroIo.observe(hero);
  }

  // About portrait: the photo's sky and far ranges dissolve into the paper as its traced ridgelines draw in and run
  // on past the photo, scrubbed by the scroll (finished and still with reduced motion).
  const aboutFig = main.querySelector('.about-photo');
  let aboutST = null;
  if (aboutFig) {
    const ridges = buildAboutSketch();
    aboutFig.classList.add('is-sketch');
    aboutFig.appendChild(ridges);
    const paths = ridges.querySelectorAll('.ridge');
    if (animated) {
      gsap.set(paths, { drawSVG: '0%' });
      const tl = gsap.timeline({ paused: true })
        .fromTo(aboutFig, { '--d': 0 }, { '--d': 1, duration: 1, ease: 'none' }, 0)
        .to(paths, { drawSVG: '100%', duration: 0.6, ease: 'power1.inOut', stagger: { amount: 0.4 } }, 0.05);
      aboutST = ScrollTrigger.create({ trigger: aboutFig, start: 'top 85%', end: 'top 20%', animation: tl, scrub: 0.8 });
    } else aboutFig.style.setProperty('--d', '1');
  }

  // Landing guide: a tiê-sangue that starts perched on the hero headline and, as the visitor scrolls, flies to perch
  // wherever the eye should go next (the trail map, the first favourite photo, the about and contact headings).
  const guideLayer = document.createElement('div');
  guideLayer.className = 'decor-guide';
  guideLayer.setAttribute('aria-hidden', 'true');
  page.append(guideLayer);
  const twigLayer = svgEl('svg', { class: 'guide-twigs', 'aria-hidden': 'true' });
  page.append(twigLayer);
  let guide = null, guideRaf = 0;

  /**
   * Focal points, in reading order. Headings that are short enough get a little ink twig of their own growing from the
   * end of their first line (the bird perches on it, clear of the letters); the trail map, the first favourite photo
   * and the portrait are perched on along their top edge.
   */
  function focusTargets() {
    const list = [hero.querySelector('.hero-title .hero-line') ?? hero.querySelector('.hero-title')];
    // Every heading, the trail map, each favourite print and, last, the closing "Siga o caderno" (the portrait's top
    // edge dissolves into the paper, so it is no perch):
    // enough perches that a resting bird always has one in view, ending where the visitor can follow the owner.
    for (const s of getSections()) if (s.el.isConnected) list.push(...s.el.querySelectorAll('h2, .map-plate, .shot-btn, .follow-end'));
    return list.filter(Boolean);
  }

  /**
   * Perch point (page coords) for a focal element. Text: on a twig past the end of the first line when there is room on
   * the right, otherwise just above the line end; never over a glyph. Boxes: on the top edge near the right corner.
   * @returns {{x: number, y: number, twig?: {x0: number, y0: number}}}
   */
  function perchOn(el, bw) {
    const pr = page.getBoundingClientRect();
    const W = page.clientWidth;
    // The headline: standing on the first letter of its last word (as in the owner's reference), no twig.
    const node = el.classList.contains('hero-line') ? el.firstChild : null;
    if (node?.nodeType === 3) {
      const txt = node.textContent.trimEnd(), at = txt.lastIndexOf(' ') + 1;
      if (at > 0) {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const r = range.getBoundingClientRect();
        // x-height top of a lowercase letter, about 42 % down the glyph box.
        return { x: r.left - pr.left + r.width * 0.45, y: r.top - pr.top + r.height * 0.42 };
      }
    }
    if (/^H[12]$/.test(el.tagName) || el.classList.contains('hero-line') || el.classList.contains('follow-end')) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getClientRects()[0] ?? el.getBoundingClientRect();
      const fs = parseFloat(getComputedStyle(el).fontSize);
      const right = r.right - pr.left, top = r.top - pr.top;
      const feetX = right + bw * 0.62 + 10;
      if (feetX + bw * 0.62 < W - 8) {
        // Twig from the line end (at x-height) rising gently to the right; the bird stands near its tip.
        return { x: feetX, y: top + fs * 0.2, twig: { x0: right + 4, y0: top + fs * 0.62 } };
      }
      return { x: Math.min(right - bw * 0.3, W - bw * 0.62), y: top - 2 };
    }
    const r = el.getBoundingClientRect();
    return { x: r.right - pr.left - bw * 0.9, y: r.top - pr.top + 1 };
  }

  /** Draws the perch twigs (ink, two leaves) for the current layout. */
  function drawTwigs() {
    twigLayer.textContent = '';
    twigLayer.setAttribute('width', page.clientWidth);
    twigLayer.setAttribute('height', page.scrollHeight);
    for (const p of perches) {
      if (!p.twig) continue;
      const { x0, y0 } = p.twig, x1 = p.x + guide.bw * 0.42, y1 = p.y - 2;
      const g = svgEl('g', { class: 'twig', 'data-k': perches.indexOf(p) }, twigLayer);
      svgEl('path', { class: 'br', d: `M${x0.toFixed(1)} ${y0.toFixed(1)}C${(x0 + (x1 - x0) * 0.35).toFixed(1)} ${(y0 - 2).toFixed(1)} ${(x0 + (x1 - x0) * 0.7).toFixed(1)} ${(y1 + 3).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`, 'stroke-width': 1.8 }, g);
      const mx = x0 + (x1 - x0) * 0.45, my = y0 + (y1 - y0) * 0.45;
      svgEl('path', { class: 'br', d: `M${mx.toFixed(1)} ${my.toFixed(1)}q4 -9 12 -12`, 'stroke-width': 1.1 }, g);
      for (const [lx, ly, rot] of [[mx + 12, my - 12, -40], [x1 - 2, y1, -10], [mx - 6, my + 1, 150]]) {
        svgEl('path', { class: 'leaf', d: LEAF, transform: `translate(${lx.toFixed(1)} ${ly.toFixed(1)}) rotate(${rot}) scale(.75)` }, g);
      }
    }
  }

  // Scroll-scrubbed flight: perch i is "in focus" at scroll anchor s[i] (its element ~45 % down the viewport). Between
  // two anchors the bird flies an arc from perch i to perch i+1 in step with the scroll (so it crosses the screen while
  // the page moves under it), resting on each perch for the first and last DWELL of the stretch.
  const DWELL = 0.14;
  let perches = [], anchors = [], cur = null, settled = false;

  function measureGuide() {
    const targets = focusTargets();
    perches = targets.map((el) => perchOn(el, guide.bw));
    const pr = page.getBoundingClientRect();
    anchors = targets.map((el, i) => (i ? Math.max(0, el.getBoundingClientRect().top - pr.top - window.innerHeight * 0.45) : 0));
    for (let i = 1; i < anchors.length; i++) anchors[i] = Math.max(anchors[i], anchors[i - 1] + 1);
    // The last perches must be reachable: squeeze anchors past the end of the page into the final stretch of scroll.
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    for (let i = anchors.length - 1, lim = maxScroll; i > 0; i--, lim -= 24) anchors[i] = Math.min(anchors[i], lim);
    for (let i = 1; i < anchors.length; i++) anchors[i] = Math.max(anchors[i], anchors[i - 1] + 1);
    drawTwigs();
    twigOn = -2;
  }

  /** Where the scroll says the bird should be: {x, y, fly, k} (k = perch index when resting). */
  function guideTarget() {
    const y = window.scrollY;
    let i = 0;
    while (i < anchors.length - 1 && y >= anchors[i + 1]) i++;
    if (i >= anchors.length - 1) return { ...perches[i], fly: false, k: i };
    const t = (y - anchors[i]) / (anchors[i + 1] - anchors[i]);
    if (t <= DWELL) return { ...perches[i], fly: false, k: i };
    if (t >= 1 - DWELL) return { ...perches[i + 1], fly: false, k: i + 1 };
    const u0 = (t - DWELL) / (1 - 2 * DWELL), u = u0 * u0 * (3 - 2 * u0);
    const a = perches[i], b = perches[i + 1];
    const lift = Math.min(120, 40 + Math.hypot(b.x - a.x, b.y - a.y) * 0.08);
    // The flight swings out through the right margin, away from the left-aligned text column.
    const lx = a.x + (b.x - a.x) * u, margin = page.clientWidth - guide.bw * 0.75, swing = Math.sin(Math.PI * u);
    return { x: lx + (Math.max(lx, margin) - lx) * swing * 0.9, y: a.y + (b.y - a.y) * u - swing * lift, fly: true, k: -1, pair: [i, i + 1] };
  }

  // A tiê does not hover: when the scroll rests mid-flight for a moment, the bird finishes the hop on its own to the
  // nearest perch, and picks the scroll-driven flight up again as soon as the page moves.
  /** Only the twig the bird is standing on is drawn, so the device never repeats like a stamp. */
  let twigOn = -2;
  function showTwig(k) {
    if (k === twigOn) return;
    twigOn = k;
    for (const g of twigLayer.children) g.classList.toggle('on', Number(g.dataset.k) === k);
  }
  const REST_MS = 280;
  let lastSY = -1, lastMove = 0, parkK = -1;
  function guideTick() {
    if (!guide || !perches.length) return;
    const sy = window.scrollY, now = performance.now();
    if (sy !== lastSY) { lastSY = sy; lastMove = now; parkK = -1; }
    let tg = guideTarget();
    if (tg.fly && now - lastMove > REST_MS) {
      // Of the two perches of this hop, settle on the one closer to the middle of the screen.
      if (parkK < 0) { const mid = sy + window.innerHeight * 0.45; parkK = tg.pair.reduce((a, b) => (Math.abs(perches[b].y - mid) < Math.abs(perches[a].y - mid) ? b : a)); }
      tg = { ...perches[parkK], fly: false, k: parkK };
    }
    if (!animated) { guide.flyTo(tg.x, tg.y, -1); showTwig(tg.k); return; }
    if (!cur) cur = { x: -90, y: -60 };
    // Glide, never dart: ease toward the target with a capped speed (~420 px/s). The bird may fall behind a fast
    // scroll and leave the screen for a moment; it always comes back and lands on the right perch.
    const dx = (tg.x - cur.x) * 0.07, dy = (tg.y - cur.y) * 0.07, cap = 7 * gsap.ticker.deltaRatio(60);
    const len = Math.hypot(dx, dy), k = len > cap ? cap / len : 1;
    cur.x += dx * k;
    cur.y += dy * k;
    const moving = Math.hypot(tg.x - cur.x, tg.y - cur.y) > 0.8;
    showTwig(tg.fly ? -1 : tg.k); // the twig grows as soon as the bird heads for it
    if (tg.fly || moving) { settled = false; guide.scrubTo(cur.x, cur.y); }
    else if (!settled) { settled = true; cur.x = tg.x; cur.y = tg.y; guide.settleAt(tg.x, tg.y, -1); }
  }

  let guideTicking = false;
  function startGuide() {
    // The tiê keeps the same size relative to the headline it starts on (0.91 of its font size), on any screen.
    const title = hero.querySelector('.hero-title');
    const fs = title ? parseFloat(getComputedStyle(title).fontSize) : 64;
    const bw = Math.round(Math.min(96, Math.max(40, fs * 0.91)));
    if (guide && Math.abs(guide.bw - bw) > 3) {
      gsap.killTweensOf(guide.mover);
      guide.mover.remove();
      guide = null;
      settled = false;
    }
    if (!guide) {
      guide = { ...makeBird({ species: 'tie', bw, side: 'right', perchX: -90, perchY: -60, W: page.clientWidth, bough: null, container: guideLayer }), bw };
      if (!guideTicking) {
        guideTicking = true;
        if (animated) gsap.ticker.add(guideTick);
        else window.addEventListener('scroll', onGuideScroll, { passive: true });
      }
    }
    measureGuide();
    if (!animated) guideTick();
  }
  const onGuideScroll = () => {
    if (guideRaf) return;
    guideRaf = requestAnimationFrame(() => { guideRaf = 0; guideTick(); });
  };

  /**
   * Hero branches and perched birds, laid out around the type and the sketch: one bird where the lens points (the
   * subject being photographed), one above the backpack, one under the buttons, a hummingbird up in the corner.
   */
  /** Places one animal of the hero landscape (feet at x, y) with its idle motion; it fades in after the sketch. */
  function heroAnimal(c, k, rotation = 0) {
    const a = createAnimal(c.k, c.h);
    const mover = document.createElement('div');
    mover.className = 'decor-mover';
    mover.appendChild(a.el);
    heroFliers.appendChild(mover);
    gsap.set(mover, { x: c.x, y: c.y, rotation });
    gsap.set(a.el, { scaleX: c.d * a.faces });
    if (!animated) return a;
    if (!heroDrawn) gsap.fromTo(mover, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.8, delay: 1.1 + k * 0.12 });
    const ctl = idleAnimal(gsap, a, c.kind, { range: c.range });
    heroCritters.push(ctl);
    if (heroVisible) ctl.play();
    return a;
  }

  /** A butterfly wandering in the open paper above the type, between the toucan and the sketch. */
  function butterflies(W, H, tb, dl, dt, s, mobile) {
    const spots = mobile
      ? [{ x: W * 0.46, y: Math.max(36, dt - 14), c: { upper: '#3C8FC7', lower: '#2E6FA8' } }]
      : [{ x: heroStage(W, tb.l, dl).X(0.54), y: H * 0.17, c: { upper: '#3C9BE0', lower: '#2C7FC2' } }];
    spots.forEach((sp, i) => {
      const fly = createButterfly(mobile ? 34 : 50, sp.c);
      const mover = document.createElement('div');
      mover.className = 'decor-mover';
      mover.appendChild(fly.el);
      heroFliers.appendChild(mover);
      gsap.set(mover, { x: sp.x, y: sp.y, rotation: -12 });
      if (!animated) return;
      gsap.fromTo(fly.wings, { scaleX: 1 }, { scaleX: 0.55, svgOrigin: fly.origin, duration: 0.14, ease: 'sine.inOut', yoyo: true, repeat: -1, repeatDelay: 0.02 });
      // A lazy figure-eight around its spot, with pauses where it flickers in place.
      const r = mobile ? 26 : 14, path = []; // desktop: it flutters about the end of its dashed trail
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        path.push({ x: sp.x + Math.sin(a + i) * r * 1.4, y: sp.y + Math.sin(2 * a + i) * r * 0.5 + Math.cos(a * 3) * 6 });
      }
      gsap.to(mover, { motionPath: { path, curviness: 1.2 }, duration: 14 + i * 3, ease: 'none', repeat: -1 });
      gsap.to(mover, { rotation: 10, duration: 1.7 + i * 0.4, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    });
  }

  /**
   * Desktop boughs after the reference: the thick left bough (sloth near the edge, toucan at the tip) and the slender
   * right stem (saíra at the tip, heliconia spikes with the hummingbird hovering by them), plus the butterfly's trail.
   */
  function desktopBoughs(W, H, text, art) {
    const U = (p) => p * 794 * heroUnit(W, H, art.s);
    const { X } = heroStage(W, text.l, art.l);
    svgEl('path', { class: 'hb-trail', d: `M${X(0.537)} ${0.19 * H}C${X(0.525)} ${0.23 * H} ${X(0.495)} ${0.22 * H} ${X(0.503)} ${0.255 * H}c4 6 14 2 10 -4` }, heroLayer);
    heroBoughs({ W, H, text, art }).forEach((b, i) => {
      const g = svgEl('g', { class: 'bough hb' }, heroLayer);
      g.innerHTML = b.markup;
      const main = svgEl('path', { d: b.main, fill: 'none', stroke: 'none' }, g);
      const at = 0.5 + i * 0.25;
      if (animated && !heroDrawn) {
        // The tapered wood grows from its base (left edge / right edge) by a clip; twigs and tendrils draw on after.
        const wood = g.querySelector('.hb-wood');
        gsap.fromTo(wood, { clipPath: b.id === 'left' ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0% 0 0%)', duration: 1.1, ease: 'power1.inOut', delay: at, clearProps: 'clipPath' });
        gsap.fromTo(g.querySelectorAll('.hb-twig'), { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.6, stagger: 0.12, delay: at + 0.7 });
        // Leaves (with their stalks and veins) unfold along the bough, base to tip.
        const leafs = [...g.querySelectorAll('.hb-leaf, .hb-leaf2')];
        if (b.id === 'right') leafs.reverse();
        gsap.fromTo(leafs, { scale: 0, opacity: 0, transformOrigin: '0% 50%' }, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(1.8)', stagger: { amount: 1 }, delay: at + 0.5 });
        gsap.fromTo(g.querySelectorAll('.hb-petiole, .hl-vein'), { opacity: 0 }, { opacity: 1, duration: 0.6, delay: at + 1.2 });
        // The heliconia opens last, just before the birds arrive.
        gsap.fromTo(g.querySelectorAll('.hb-hstem'), { opacity: 0 }, { opacity: 1, duration: 0.3, delay: at + 1.45 });
        gsap.fromTo(g.querySelectorAll('.hb-flower, .hb-flower-tip'), { scale: 0, opacity: 0, transformOrigin: '0% 50%' }, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2)', stagger: 0.08, delay: at + 1.5 });
      }
      const bough = { el: g, origin: `${b.base[0]} ${b.base[1]}`, side: b.id };
      const from = () => ({ x: b.id === 'left' ? -120 : W + 120, y: -90 - i * 30 });
      const perch = (species, bw, x, y) => {
        const bird = makeBird({ species, bw, side: b.id, perchX: x, perchY: y, W, bough, container: heroFliers, from });
        heroBirds.push({ ...bird, arrive: (k) => gsap.delayedCall(0.2 + k * 0.7, bird.flyIn) });
        if (heroDrawn) bird.perchNow();
      };
      if (b.id === 'left') {
        // Sloth hanging near the edge, whole body on screen, its hands along the bough's slope; it ends above the
        // headline (or left of it).
        const tr = hero.querySelector('.hero-title')?.getBoundingClientRect(), hr0 = hero.getBoundingClientRect();
        const titleTop = tr ? tr.top - hr0.top : H, titleL = tr ? tr.left - hr0.left : W;
        const L = main.getTotalLength();
        let h = U(0.17), p0 = null, p1 = null;
        for (let pass = 0; pass < 2; pass++) {
          const hx = 8 + 0.02 * W + 0.36 * h * 1.17; // hands sit 36 % into the drawing's width
          let s = 0;
          while (s < L && main.getPointAtLength(s).x < hx) s += 2;
          p0 = main.getPointAtLength(s); p1 = main.getPointAtLength(Math.min(L, s + 12));
          const room = titleTop - 14 - p0.y;
          if (hx + 0.64 * h * 1.17 > titleL - 10 && room < 0.9 * h) h = Math.max(U(0.09), room / 0.9);
        }
        const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x) * 57.2958;
        const a = heroAnimal({ k: 'preguica', x: p0.x, y: p0.y + 1, h, kind: 'hang', d: 1 }, 0, ang + 17.7);
        a.branch?.remove();
        perch('tucano', Math.round(U(0.12)), X(0.458), main.getPointAtLength(main.getTotalLength() * 0.93).y + 1);
      } else {
        perch('saira', Math.round(U(0.07)), b.tip[0] + 0.012 * W, b.tip[1] + 1);
        perch('beija', Math.round(U(0.085)), X(HUMMER.x), HUMMER.y * H);
      }
    });
  }

  function buildHeroScene() {
    heroCtx?.revert();
    heroLayer.textContent = '';
    heroFliers.textContent = '';
    heroBirds = [];
    for (const c of heroCritters) c.kill();
    heroCritters = [];
    const W = hero.clientWidth, H = hero.clientHeight;
    if (!W || !H) return;
    heroLayer.setAttribute('viewBox', `0 0 ${W} ${H}`);
    heroLand.setAttribute('viewBox', `0 0 ${W} ${H}`);
    heroLand.textContent = '';
    const hr = hero.getBoundingClientRect();
    const rel = (el) => { const r = el.getBoundingClientRect(); return { l: r.left - hr.left, t: r.top - hr.top, r: r.right - hr.left, b: r.bottom - hr.top }; };
    const text = ['.hero-label', '.hero-title', '.hero-sub', '.hero-actions'].map((s) => hero.querySelector(s)).filter(Boolean).map(rel);
    const tb = { l: Math.min(...text.map((r) => r.l)), t: Math.min(...text.map((r) => r.t)), r: Math.max(...text.map((r) => r.r)), b: Math.max(...text.map((r) => r.b)) };
    const ar = rel(art);
    const s = Math.min((ar.r - ar.l) / 537, (ar.b - ar.t) / 429);
    const dl = ar.r - 537 * s, dt = ar.b - 429 * s; // drawn box of the sketch (xMaxYMax meet)
    const mobile = W < 600 || tb.t > dt + 200 * s; // stacked layout: sketch above the type
    const specs = [];
    if (mobile) {
      specs.push({ side: 'right', tipY: Math.max(34, dt - 6), tipU: Math.min(120, W * 0.3), species: 'saira', bw: 40 });
      specs.push({ side: 'left', tipY: Math.max(24, dt - 26), tipU: Math.min(70, W * 0.18), species: null }); // above the lens
    }
    // Desktop: the two painted boughs of the reference come from hero-land.js (desktopBoughs below).
    // The type and the buttons (the actions row itself spans the full column; its buttons do not).
    const btns = [...hero.querySelectorAll('.hero-actions > *')].map(rel);
    // The right edge of the actual glyphs (the title's box reserves 9.5em whatever the line lengths).
    const inkRight = (e) => {
      // Text nodes only: element ranges also report the boxes of inline-block line spans.
      let right = 0;
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) right = Math.max(right, r.right - hr.left);
      }
      return right;
    };
    const textR = Math.max(...['.hero-title', '.hero-sub'].map((q) => hero.querySelector(q)).filter(Boolean).map(inkRight), ...btns.map((r) => r.r));
    const textBox = { l: tb.l, t: tb.t, r: textR, b: Math.max(tb.b, ...btns.map((r) => r.b)), btnR: Math.max(0, ...btns.map((r) => r.r)) };

    heroCtx = gsap.context(() => {
      butterflies(W, H, tb, dl, dt, s, mobile);
      const land = heroLand_({ W, H, text: textBox, art: { l: dl, t: dt, s }, mobile });
      heroLand.innerHTML = land.markup;
      // The ground fades in early, so the figure is drawn onto a landscape rather than pasted over it.
      if (animated && !heroDrawn) gsap.fromTo(heroLand, { opacity: 0 }, { opacity: 1, duration: 1.2, delay: 0.2, ease: 'sine.out' });
      if (land.markup) hero.classList.add('has-land'); // the landscape replaces the scroll cue
      else hero.classList.remove('has-land');
      land.cast.forEach((c, k) => heroAnimal(c, k));
      if (!mobile) desktopBoughs(W, H, textBox, { l: dl, t: dt, s });
      specs.forEach((sp, i) => {
        const rnd = mulberry32(4401 + i * 131);
        const g = sp.tipU + 60;
        const startY = sp.startY ?? sp.tipY + 46 + rnd() * 24;
        // Twigs stay short (<= ~110 px) however long the bough is, so they never reach the type.
        const twigScale = sp.big ? 0.42 : Math.min(mobile ? 0.35 : 0.55, 110 / (g * 0.7 + 30));
        const b = growBranch({ rnd, g, startY, tipY: sp.tipY, tipU: sp.tipU, bw: sp.bw ?? 40, twigScale, reach: 8, leafScale: mobile ? 0.6 : sp.big ? 1.25 : 0.9 });
        const outer = svgEl('g', sp.side === 'right' ? { transform: `translate(${W} 0) scale(-1 1)` } : {}, heroLayer);
        const inner = svgEl('g', { class: 'bough' }, outer);
        const main = svgEl('path', { class: 'br', d: b.main, 'stroke-width': sp.big ? 3.2 : 2 }, inner);
        const twigs = b.twigs.map((t) => svgEl('path', { class: 'br', d: t.d, 'stroke-width': t.width }, inner));
        const leaves = b.leaves.map((l) => {
          const lg = svgEl('g', { transform: `translate(${l.u.toFixed(1)} ${l.y.toFixed(1)}) rotate(${(l.rot * 57.2958).toFixed(0)}) scale(${(l.s / 15).toFixed(2)})` }, inner);
          return svgEl('path', { class: 'leaf', d: LEAF }, lg);
        });
        if (animated && !heroDrawn) {
          const at = 0.5 + i * 0.18;
          gsap.fromTo(main, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.9, ease: 'power1.inOut', delay: at });
          if (twigs.length) gsap.fromTo(twigs, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.4, stagger: 0.06, delay: at + 0.35 });
          if (leaves.length) gsap.fromTo(leaves, { scale: 0, opacity: 0, transformOrigin: '0px 0px' }, { scale: 1, opacity: 1, duration: 0.3, ease: 'back.out(2.4)', stagger: { amount: 0.5 }, delay: at + 0.6 });
        }
        if (!sp.species) return;
        const perchX = sp.side === 'left' ? sp.tipU : W - sp.tipU;
        const bough = { el: inner, origin: `0 ${startY.toFixed(1)}`, side: sp.side };
        const from = () => ({ x: sp.side === 'left' ? -120 : W + 120, y: -90 - i * 30 });
        const bird = makeBird({ species: sp.species, bw: sp.bw, side: sp.side, perchX, perchY: sp.tipY, W, bough, container: heroFliers, from });
        heroBirds.push({ ...bird, arrive: (k) => gsap.delayedCall(0.2 + k * 0.7, bird.flyIn) });
        if (heroDrawn) bird.perchNow();
        // Extra birds perched part-way along the main bough (side space -> screen space).
        for (const ex of sp.extra ?? []) {
          const pt = main.getPointAtLength(main.getTotalLength() * ex.at);
          const x = sp.side === 'left' ? pt.x : W - pt.x;
          const extra = makeBird({ species: ex.species, bw: ex.bw, side: sp.side, perchX: x, perchY: pt.y, W, bough, container: heroFliers, from });
          heroBirds.push({ ...extra, arrive: (k) => gsap.delayedCall(0.2 + k * 0.7, extra.flyIn) });
          if (heroDrawn) extra.perchNow();
        }
      });
    }, heroLayer);
  }

  let ctx = null;
  let seekers = [];
  let observers = [];
  let timer = 0;

  function teardown() {
    for (const o of observers) o.disconnect();
    observers = [];
    ctx?.revert();
    ctx = null;
    seekers = [];
    layer.textContent = '';
    fliers.textContent = '';
  }

  function build() {
    teardown();
    const W = page.clientWidth;
    const top0 = hero.offsetHeight;
    const H = page.offsetHeight - top0;
    const cs = getComputedStyle(main);
    const inner = Math.floor(main.getBoundingClientRect().left + parseFloat(cs.paddingLeft));
    // Desktop: branches stay >= CLEAR px away from the content box. Narrow screens: a thin vine inside the page margin.
    const CLEAR = 24;
    const mobile = inner - CLEAR < 40;
    const g = mobile ? inner - 6 : inner - CLEAR;
    if (g < 10 || H <= 0) return;
    for (const l of [layer, fliers]) { l.style.top = top0 + 'px'; l.style.height = H + 'px'; }
    const scrollTop0 = () => window.scrollY - top0;

    const svgs = {};
    for (const side of mobile ? ['right'] : ['left', 'right']) {
      const s = svgEl('svg', { class: 'decor-side side-' + side, height: H, viewBox: `0 0 ${g} ${H}` }, layer);
      s.style.width = g + 'px';
      s.style[side] = '0px';
      svgs[side] = s;
    }
    const sections = getSections().filter((s) => s.el.isConnected);
    const birdSections = mobile ? sections.slice(-3) : sections.slice(0, 6);

    ctx = gsap.context(() => {
      sections.forEach((sec, i) => {
        const r = sec.el.getBoundingClientRect();
        const secTop = r.top + window.scrollY - top0;
        const hr = (sec.el.querySelector('h2') ?? sec.el).getBoundingClientRect();
        const hy = hr.top + hr.height / 2 + window.scrollY - top0;
        const hasBird = birdSections.includes(sec);
        const birdSide = mobile ? 'right' : sec.side;
        const bw = mobile ? 36 : Math.min(84, Math.max(40, g * 0.62));
        const tl = gsap.timeline({ paused: true });
        let bough = null;

        for (const side of mobile ? ['right'] : ['left', 'right']) {
          const isBird = side === birdSide;
          const rnd = mulberry32(i * 977 + (side === 'left' ? 11 : 29));
          const tipU = isBird ? (mobile ? 32 : Math.max(bw * 0.5 + 4, Math.min(g - bw * 0.5 - 4, 200))) : Math.min(g - 4, 120 + rnd() * 60);
          const tipY = isBird ? hy + bw * 0.34 : secTop + Math.min(r.height * 0.55, 520) + rnd() * 60;
          const startY = tipY + (mobile ? 40 : 58) + rnd() * 26;
          const b = growBranch({ rnd, g, startY, tipY, tipU, bw, twigScale: mobile ? 0.5 : 1, reach: mobile ? 4 : 16, leafScale: mobile ? 0.55 : 1 });
          const outer = svgEl('g', side === 'right' ? { transform: `translate(${g} 0) scale(-1 1)` } : {}, svgs[side]);
          const inner = svgEl('g', { class: 'bough' }, outer);
          const mainPath = svgEl('path', { class: 'br', d: b.main, 'stroke-width': 2 }, inner);
          const twigs = b.twigs.map((t) => svgEl('path', { class: 'br', d: t.d, 'stroke-width': t.width }, inner));
          const leaves = b.leaves.map((l) => {
            const lg = svgEl('g', { transform: `translate(${l.u.toFixed(1)} ${l.y.toFixed(1)}) rotate(${(l.rot * 57.2958).toFixed(0)}) scale(${(l.s / 15).toFixed(2)})` }, inner);
            return svgEl('path', { class: 'leaf', d: LEAF }, lg);
          });
          const d0 = isBird ? 0 : 0.08;
          tl.fromTo(mainPath, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.5, ease: 'none' }, d0);
          if (twigs.length) tl.fromTo(twigs, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.22, ease: 'none', stagger: 0.05 }, d0 + 0.12);
          if (leaves.length) tl.fromTo(leaves, { scale: 0, opacity: 0, transformOrigin: '0px 0px' }, { scale: 1, opacity: 1, duration: 0.14, ease: 'back.out(2.4)', stagger: { amount: 0.3 } }, d0 + 0.3);
          // The woodpecker clings to a dead snag rising from the bough tip instead of sitting on it.
          // It leans inward when the gutter is narrow, so the bird (which hangs outward of it) stays on screen.
          let perchY = tipY, perchU = tipU;
          if (isBird && sec.species === 'picapau') {
            const sh = bw * 1.3, topU = Math.max(tipU, bw * 1.2);
            const snag = svgEl('path', { class: 'br', d: `M${tipU} ${tipY + 1}C${tipU + 2 + (topU - tipU) * 0.3} ${tipY - sh * 0.4} ${topU - 2} ${tipY - sh * 0.7} ${topU + 1} ${tipY - sh}l-3 -6`, 'stroke-width': 2.6 }, inner);
            tl.fromTo(snag, { drawSVG: '0%' }, { drawSVG: '100%', duration: 0.2, ease: 'none' }, d0 + 0.3);
            perchY = tipY - sh * 0.42;
            perchU = tipU + (topU - tipU) * 0.45;
          }
          if (isBird) bough = { el: inner, origin: `0 ${startY.toFixed(1)}`, tipU, tipY, perchU, perchY, side };
        }
        tl.to({}, { duration: 0.001 }, 1);

        const bird = hasBird && bough && birdFits(sec.el, bough, bw, W, top0)
          ? makeBird({ species: sec.species, bw, side: bough.side, perchX: bough.side === 'left' ? bough.perchU : W - bough.perchU, perchY: bough.perchY, W, bough, scrollTop0 })
          : null;

        if (animated) {
          ScrollTrigger.create({ trigger: sec.el, start: 'top 95%', end: 'top 45%', animation: tl, scrub: 0.6, onUpdate: (self) => bird?.onProgress(self.progress) });
          if (bird) {
            const io = new IntersectionObserver(([e]) => bird.setActive(e.isIntersecting), { rootMargin: '80px 0px' });
            io.observe(sec.el);
            observers.push(io);
          }
        } else {
          tl.progress(1);
          bird?.perchNow();
        }
        seekers.push((p) => { tl.progress(Math.min(1, p)); bird?.seek(p); });
      });
    }, layer);
  }

  /**
   * Narrow screens: the bird sits partly over the page margin, so require >= 24 px of clear space around it
   * (text ranges of headings, boxes of paragraphs and images). Desktop birds live entirely in the gutter.
   */
  function birdFits(section, bough, bw, W, top0) {
    if (bough.tipU + bw * 0.5 + 4 <= (Math.floor(main.getBoundingClientRect().left + parseFloat(getComputedStyle(main).paddingLeft)) - 24)) return true;
    const cx = bough.side === 'left' ? bough.tipU : W - bough.tipU;
    const box = { l: cx - bw * 0.5 - 24, r: cx + bw * 0.5 + 24, t: bough.tipY - bw * 0.8 - 24 + top0, b: bough.tipY + 28 + top0 };
    const hit = (rc) => rc.width > 0 && rc.height > 0 && rc.left < box.r && rc.right > box.l && rc.top + window.scrollY < box.b && rc.bottom + window.scrollY > box.t;
    for (const n of section.querySelectorAll('h2, h3, p, figure, dl, ul, a')) {
      let rc = n.getBoundingClientRect();
      if (/^H[23]$/.test(n.tagName)) { const range = document.createRange(); range.selectNodeContents(n); rc = range.getBoundingClientRect(); }
      if (hit(rc)) return false;
    }
    return true;
  }

  /** One bird's flight / landing / idle state machine. */
  function makeBird({ species, bw, side, perchX, perchY, W, bough, scrollTop0, container = fliers, from = null }) {
    const bird = createBird(species, bw);
    const mover = document.createElement('div');
    mover.className = 'decor-mover';
    mover.appendChild(bird.el);
    container.appendChild(mover);
    let inward = side === 'left' ? 1 : -1;
    gsap.set(bird.el, { transformOrigin: `${bird.feet.x}px ${bird.feet.y}px`, scaleX: inward });
    gsap.set([bird.wings.up, bird.wings.mid, bird.wings.down], { autoAlpha: 0 });
    gsap.set(bird.wings.fold, { autoAlpha: 1 });
    gsap.set(mover, { x: perchX, y: perchY, autoAlpha: 0, rotation: 0 });

    let state = 'hidden';
    let idleCall = null;
    let active = true;
    let flight = null;
    let lx = 0, ly = 0, lsy = 0, face = inward, tiltNow = 0;
    const setRot = gsap.quickSetter(mover, 'rotation');
    const setFace = gsap.quickSetter(bird.el, 'scaleX');

    const flap = gsap.timeline({ repeat: -1, paused: true });
    POSES.forEach((pose, k) => {
      flap.set([bird.wings.up, bird.wings.mid, bird.wings.down, bird.wings.fold], { autoAlpha: 0 }, k * FLAP_STEP);
      flap.set(bird.wings[pose], { autoAlpha: 1 }, k * FLAP_STEP);
    });
    flap.set({}, {}, POSES.length * FLAP_STEP);

    // Hummingbirds never fold: on the "perch" they hover, wings blurring and the body bobbing.
    let bob = null;
    const fold = () => {
      bird.setFlying(false);
      if (bird.hover && state === 'perched' && animated) {
        flap.timeScale(2.6).play();
        bob = bob ?? gsap.to(bird.el, { y: -3, duration: 0.7, ease: 'sine.inOut', yoyo: true, repeat: -1 });
        return;
      }
      flap.pause();
      gsap.set([bird.wings.up, bird.wings.mid, bird.wings.down], { autoAlpha: 0 });
      gsap.set(bird.wings.fold, { autoAlpha: 1 });
    };

    function startFlap() {
      bob?.kill(); bob = null;
      gsap.set(bird.el, { y: 0 });
      bird.setFlying(true);
      flap.timeScale(bird.hover ? 2.6 : 1).play(0);
    }

    function steer() {
      const x = gsap.getProperty(mover, 'x'), y = gsap.getProperty(mover, 'y');
      const dx = x - lx, dy = y - ly;
      lx = x; ly = y;
      if (Math.abs(dx) > 0.2) face = dx > 0 ? 1 : -1;
      const tilt = Math.max(-38, Math.min(38, Math.atan2(dy, Math.abs(dx) + 0.01) * 57.2958));
      tiltNow += (tilt * face - tiltNow) * 0.2;
      setRot(tiltNow);
      setFace(face);
    }

    function makeFlight() {
      const start = from?.();
      const sy = start ? start.y : scrollTop0() - 160;
      const sx = start ? start.x : side === 'left' ? W * 0.36 : W * 0.64;
      // Section birds dive in from above the viewport; hero birds come in from off-screen at the side.
      const path = start ? [
        { x: sx, y: sy },
        { x: (sx + perchX) / 2, y: Math.min(sy, perchY) + 40 },
        { x: perchX + inward * 160, y: perchY + 60 },
        { x: perchX, y: perchY },
      ] : [
        { x: sx, y: sy },
        { x: sx - inward * 40, y: perchY + 260 },
        { x: perchX + inward * 220, y: perchY + 90 },
        { x: perchX, y: perchY },
      ];
      lx = sx; ly = sy; tiltNow = 0;
      gsap.set(mover, { x: sx, y: sy, autoAlpha: 1 });
      return gsap.to(mover, { motionPath: { path, type: 'cubic' }, duration: 1.8, ease: 'power1.inOut', paused: true, onUpdate: steer, onComplete: land });
    }

    function land() {
      state = 'perched';
      fold();
      gsap.to(mover, { rotation: 0, duration: 0.2 });
      if (!bird.hover) gsap.timeline()
        .to(bird.rig, { scaleY: 0.86, scaleX: 1.07, svgOrigin: bird.pivot.rig, duration: 0.12, ease: 'power2.out' })
        .to(bird.rig, { scaleY: 1, scaleX: 1, svgOrigin: bird.pivot.rig, duration: 0.55, ease: 'elastic.out(1, 0.5)' });
      if (bough && !bird.hover) {
        gsap.timeline()
          .to(bough.el, { rotation: 2.4, svgOrigin: bough.origin, duration: 0.14, ease: 'power2.out' })
          .to(bough.el, { rotation: 0, svgOrigin: bough.origin, duration: 1, ease: 'elastic.out(1, 0.35)' });
      }
      gsap.timeline()
        .to(mover, { y: perchY + 3, duration: 0.14, ease: 'power2.out' })
        .to(mover, { y: perchY, duration: 1, ease: 'elastic.out(1, 0.35)' });
      // Turn around on the branch to face into the page, then idle.
      gsap.to(bird.el, { scaleX: inward, duration: 0.24, ease: 'sine.inOut', delay: 0.9, onStart: () => { face = inward; } });
      idleCall = gsap.delayedCall(2.2, idleTick);
      idleCall.paused(!active);
    }

    function idleTick() {
      if (state !== 'perched') return;
      const k = Math.random();
      if (k < 0.65) gsap.to(bird.head, { rotation: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 8) * bird.headTurn, svgOrigin: bird.pivot.head, duration: 0.26, yoyo: true, repeat: 1, repeatDelay: 0.4 + Math.random() * 0.8, ease: 'sine.inOut' });
      if (k > 0.35) gsap.to(bird.tail, { rotation: -10, svgOrigin: bird.pivot.tail, duration: 0.11, yoyo: true, repeat: 3, ease: 'sine.inOut' });
      idleCall = gsap.delayedCall(2 + Math.random() * 2.6, idleTick);
      idleCall.paused(!active);
    }

    function flyIn() {
      if (state !== 'hidden') return;
      state = 'flying';
      startFlap();
      flight = makeFlight();
      flight.play();
    }

    function flyAway() {
      if (state !== 'perched' && state !== 'flying') return;
      state = 'leaving';
      idleCall?.kill();
      flight?.kill();
      gsap.killTweensOf([mover, bird.el]);
      startFlap();
      face = -inward;
      gsap.to(bird.el, { scaleX: face, duration: 0.15 });
      gsap.to(mover, {
        x: side === 'left' ? -170 : W + 170, y: gsap.getProperty(mover, 'y') - 240, rotation: -24 * face, duration: 1.15, ease: 'power2.in',
        onComplete: () => { state = 'hidden'; fold(); gsap.set(mover, { autoAlpha: 0, rotation: 0 }); },
      });
    }

    function perchNow() {
      state = 'perched';
      flight?.kill();
      idleCall?.kill();
      fold();
      gsap.set(mover, { x: perchX, y: perchY, autoAlpha: 1, rotation: 0 });
      gsap.set(bird.el, { scaleX: inward });
    }

    /**
     * Flies from wherever the bird is to a new perch (x, y) along an arc, then lands and faces `face` (1 = right).
     * Used by the landing guide bird, which hops between focal points as the visitor scrolls.
     */
    function flyTo(x, y, faceTo) {
      idleCall?.kill();
      flight?.kill();
      gsap.killTweensOf(mover);
      perchX = x; perchY = y; inward = faceTo;
      if (!animated) { perchNow(); return; }
      const sx = gsap.getProperty(mover, 'x'), sy = gsap.getProperty(mover, 'y');
      const dist = Math.hypot(x - sx, y - sy);
      if (dist < 4) { if (state !== 'perched') land(); return; }
      state = 'flying';
      startFlap();
      const lift = Math.min(220, 60 + dist * 0.18);
      const path = [{ x: sx, y: sy }, { x: sx + (x - sx) * 0.3, y: Math.min(sy, y) - lift }, { x: sx + (x - sx) * 0.75, y: Math.min(sy, y) - lift * 0.6 }, { x, y }];
      lx = sx; ly = sy; tiltNow = 0;
      gsap.set(mover, { autoAlpha: 1 });
      flight = gsap.to(mover, { motionPath: { path, type: 'cubic' }, duration: Math.min(2.2, 0.8 + dist / 900), ease: 'power1.inOut', onUpdate: steer, onComplete: land });
    }

    /** Scroll-driven flight: puts the bird at (x, y) this frame, flapping and steering. */
    function scrubTo(x, y) {
      if (state !== 'flying') {
        idleCall?.kill();
        flight?.kill();
        gsap.killTweensOf(mover);
        state = 'flying';
        startFlap();
        lx = gsap.getProperty(mover, 'x'); ly = gsap.getProperty(mover, 'y'); lsy = window.scrollY;
        gsap.set(mover, { autoAlpha: 1 });
      }
      // Position is written straight to the style as well: GSAP keeps the cached x/y but does not re-render this
      // element's transform when it is set every frame from a ticker callback.
      gsap.set(mover, { x, y });
      // Steer by the motion seen on screen (the page scrolls under the bird), not by its page coordinates.
      const sy = window.scrollY, dx = x - lx, dy = (y - sy) - (ly - lsy);
      lx = x; ly = y; lsy = sy;
      if (Math.abs(dx) > 0.3) face = dx > 0 ? 1 : -1;
      const tilt = Math.max(-30, Math.min(30, Math.atan2(dy, Math.abs(dx) + 0.01) * 57.2958));
      tiltNow += (tilt * face - tiltNow) * 0.15;
      setFace(face);
      mover.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${tiltNow.toFixed(1)}deg)`;
    }

    /** Ends a scroll-driven flight on a perch: lands (squash, bounce) and starts idling, facing `faceTo`. */
    function settleAt(x, y, faceTo) {
      perchX = x; perchY = y; inward = faceTo;
      gsap.set(mover, { x, y, autoAlpha: 1 });
      mover.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (state !== 'perched') land();
    }

    return {
      mover,
      perchNow,
      flyIn,
      flyTo,
      scrubTo,
      settleAt,
      onProgress(p) {
        if (state === 'hidden' && p > FLY_IN_AT) flyIn();
        else if ((state === 'perched' || state === 'flying') && p < FLY_AWAY_AT) flyAway();
      },
      setActive(on) {
        active = on;
        idleCall?.paused(!on);
        if (bird.hover && state === 'perched') { flap.paused(!on); bob?.paused(!on); }
      },
      /** Debug: freezes the bird at progress p (0..1): hidden, mid-flight, or perched. */
      seek(p) {
        flight?.kill();
        idleCall?.kill();
        flap.pause();
        if (p <= FLY_IN_AT) { gsap.set(mover, { autoAlpha: 0 }); state = 'hidden'; return; }
        const q = Math.min(1, (p - FLY_IN_AT) / (1 - FLY_IN_AT));
        if (q >= 1) { perchNow(); return; }
        state = 'flying';
        flight = makeFlight();
        flight.progress(q).pause();
        gsap.set([bird.wings.up, bird.wings.mid, bird.wings.down, bird.wings.fold], { autoAlpha: 0 });
        gsap.set(bird.wings[POSES[Math.floor(q * 40) % POSES.length]], { autoAlpha: 1 });
      },
    };
  }

  const seekAll = (p) => { for (const s of seekers) s(p); };
  // Rebuild when the page height changes (featured photos and images arrive late) or the viewport resizes.
  let heroSize = '';
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // The hero scene is rebuilt only when the hero itself changes size (not when the page below it grows).
      const hs = `${hero.clientWidth}x${hero.clientHeight}`;
      if (hs !== heroSize) { heroSize = hs; buildHeroScene(); }
      hero.classList.remove('is-resizing');
      page.classList.remove('decor-resizing');
      build();
      startGuide();
      if (frozen) seekAll(parseFloat(dbg[1]));
      ScrollTrigger.refresh();
      window.__decorReady = true;
    }, 160);
  }
  const ro = new ResizeObserver(schedule);
  ro.observe(page);
  // While the window is being resized the hero scene (laid out in px for one size) fades out, then returns rebuilt.
  const onResize = () => {
    if (heroSize && `${hero.clientWidth}x${hero.clientHeight}` !== heroSize) { hero.classList.add('is-resizing'); page.classList.add('decor-resizing'); }
    schedule();
  };
  window.addEventListener('resize', onResize);
  window.__decorSeek = seekAll;

  return {
    refresh: schedule,
    scrollTo(el) {
      if (!lenis) return false;
      lenis.scrollTo(el, { duration: 1.3, onComplete: () => el.focus({ preventScroll: true }) });
      return true;
    },
    pause() { lenis?.stop(); sketchAnim?.pause(); },
    resume() { lenis?.start(); sketchAnim?.resume(); },
    dispose() {
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      delete window.__decorSeek;
      window.__decorReady = false;
      heroIo?.disconnect();
      sketchAnim?.dispose();
      heroCtx?.revert();
      heroLayer.remove();
      aboutST?.kill();
      heroFliers.remove();
      window.removeEventListener('scroll', onGuideScroll);
      gsap.ticker.remove(guideTick);
      cancelAnimationFrame(guideRaf);
      guideLayer.remove();
      twigLayer.remove();
      teardown();
      if (lenis) { gsap.ticker.remove(lenisTick); lenis.destroy(); }
      layer.remove();
      fliers.remove();
    },
  };
}
