import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { MotionPathPlugin } from 'gsap/MotionPathPlugin';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { growBranch, mulberry32 } from './branches.js';
import { createBird, PIVOT } from './birds.js';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, MotionPathPlugin);

const NS = 'http://www.w3.org/2000/svg';
const LEAF = 'M0 0C3 -5 10 -5 15 0C10 5 3 5 0 0Z';
const FLY_IN_AT = 0.5;    // branch progress at which the section's bird starts its flight
const FLY_AWAY_AT = 0.38; // progress below which a bird leaves (scrolling back up)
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
          const tipU = isBird ? (mobile ? 24 : Math.max(bw * 0.5 + 4, Math.min(g - bw * 0.5 - 4, 200))) : Math.min(g - 4, 120 + rnd() * 60);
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
          if (isBird) bough = { el: inner, origin: `0 ${startY.toFixed(1)}`, tipU, tipY, side };
        }
        tl.to({}, { duration: 0.001 }, 1);

        const bird = hasBird && bough && birdFits(sec.el, bough, bw, W, top0)
          ? makeBird({ species: sec.species, bw, side: bough.side, perchX: bough.side === 'left' ? bough.tipU : W - bough.tipU, perchY: bough.tipY, W, bough, scrollTop0 })
          : null;

        if (animated) {
          ScrollTrigger.create({ trigger: sec.el, start: 'top 85%', end: 'top 25%', animation: tl, scrub: 1, onUpdate: (self) => bird?.onProgress(self.progress) });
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
  function makeBird({ species, bw, side, perchX, perchY, W, bough, scrollTop0 }) {
    const bird = createBird(species, bw);
    const mover = document.createElement('div');
    mover.className = 'decor-mover';
    mover.appendChild(bird.el);
    fliers.appendChild(mover);
    const inward = side === 'left' ? 1 : -1;
    gsap.set(bird.el, { transformOrigin: `${(46 / 100) * bw}px ${(72 / 80) * bw * 0.8}px`, scaleX: inward });
    gsap.set([bird.wings.up, bird.wings.mid, bird.wings.down], { autoAlpha: 0 });
    gsap.set(bird.wings.fold, { autoAlpha: 1 });
    gsap.set(mover, { x: perchX, y: perchY, autoAlpha: 0, rotation: 0 });

    let state = 'hidden';
    let idleCall = null;
    let active = true;
    let flight = null;
    let lx = 0, ly = 0, face = inward, tiltNow = 0;
    const setRot = gsap.quickSetter(mover, 'rotation');
    const setFace = gsap.quickSetter(bird.el, 'scaleX');

    const flap = gsap.timeline({ repeat: -1, paused: true });
    POSES.forEach((pose, k) => {
      flap.set([bird.wings.up, bird.wings.mid, bird.wings.down, bird.wings.fold], { autoAlpha: 0 }, k * FLAP_STEP);
      flap.set(bird.wings[pose], { autoAlpha: 1 }, k * FLAP_STEP);
    });
    flap.set({}, {}, POSES.length * FLAP_STEP);

    const fold = () => {
      flap.pause();
      gsap.set([bird.wings.up, bird.wings.mid, bird.wings.down], { autoAlpha: 0 });
      gsap.set(bird.wings.fold, { autoAlpha: 1 });
    };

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
      const sy = scrollTop0() - 160;
      const sx = side === 'left' ? W * 0.36 : W * 0.64;
      const path = [
        { x: sx, y: sy },
        { x: sx - inward * 40, y: perchY + 260 },
        { x: perchX + inward * 220, y: perchY + 90 },
        { x: perchX, y: perchY },
      ];
      lx = sx; ly = sy; tiltNow = 0;
      gsap.set(mover, { x: sx, y: sy, autoAlpha: 1 });
      return gsap.to(mover, { motionPath: { path, type: 'cubic' }, duration: 2.8, ease: 'power1.inOut', paused: true, onUpdate: steer, onComplete: land });
    }

    function land() {
      state = 'perched';
      fold();
      gsap.to(mover, { rotation: 0, duration: 0.2 });
      gsap.timeline()
        .to(bird.rig, { scaleY: 0.86, scaleX: 1.07, svgOrigin: PIVOT.rig, duration: 0.12, ease: 'power2.out' })
        .to(bird.rig, { scaleY: 1, scaleX: 1, svgOrigin: PIVOT.rig, duration: 0.55, ease: 'elastic.out(1, 0.5)' });
      gsap.timeline()
        .to(bough.el, { rotation: 2.4, svgOrigin: bough.origin, duration: 0.14, ease: 'power2.out' })
        .to(bough.el, { rotation: 0, svgOrigin: bough.origin, duration: 1, ease: 'elastic.out(1, 0.35)' });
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
      if (k < 0.65) gsap.to(bird.head, { rotation: (Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 8), svgOrigin: PIVOT.head, duration: 0.26, yoyo: true, repeat: 1, repeatDelay: 0.4 + Math.random() * 0.8, ease: 'sine.inOut' });
      if (k > 0.35) gsap.to(bird.tail, { rotation: -10, svgOrigin: PIVOT.tail, duration: 0.11, yoyo: true, repeat: 3, ease: 'sine.inOut' });
      idleCall = gsap.delayedCall(2 + Math.random() * 2.6, idleTick);
      idleCall.paused(!active);
    }

    function flyIn() {
      if (state !== 'hidden') return;
      state = 'flying';
      flap.play(0);
      flight = makeFlight();
      flight.play();
    }

    function flyAway() {
      if (state !== 'perched' && state !== 'flying') return;
      state = 'leaving';
      idleCall?.kill();
      flight?.kill();
      gsap.killTweensOf([mover, bird.el]);
      flap.play(0);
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

    return {
      perchNow,
      onProgress(p) {
        if (state === 'hidden' && p > FLY_IN_AT) flyIn();
        else if ((state === 'perched' || state === 'flying') && p < FLY_AWAY_AT) flyAway();
      },
      setActive(on) { active = on; idleCall?.paused(!on); },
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
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      build();
      if (frozen) seekAll(parseFloat(dbg[1]));
      ScrollTrigger.refresh();
      window.__decorReady = true;
    }, 160);
  }
  const ro = new ResizeObserver(schedule);
  ro.observe(page);
  window.addEventListener('resize', schedule);
  window.__decorSeek = seekAll;

  return {
    refresh: schedule,
    scrollTo(el) {
      if (!lenis) return false;
      lenis.scrollTo(el, { duration: 1.3, onComplete: () => el.focus({ preventScroll: true }) });
      return true;
    },
    pause() { lenis?.stop(); },
    resume() { lenis?.start(); },
    dispose() {
      clearTimeout(timer);
      ro.disconnect();
      window.removeEventListener('resize', schedule);
      delete window.__decorSeek;
      window.__decorReady = false;
      teardown();
      if (lenis) { gsap.ticker.remove(lenisTick); lenis.destroy(); }
      layer.remove();
      fliers.remove();
    },
  };
}
