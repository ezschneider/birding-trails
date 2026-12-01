import './ui/tokens.css';
import './style.css';
import './ui/trail.css';
import { t } from './i18n/index.js';
import { trails } from './trails/index.js';
import { showHome } from './ui/home.js';
import { createMapStage, ensureMapStageStyle, withMapTransition } from './engine/transition/stage.js';

/**
 * The 3D engine (three.js and everything that needs it) is NOT part of the landing page: it is imported on demand, when a
 * map plate is hovered / focused (prefetch) or a trail is opened.
 * @type {Promise<object>|null}
 */
let enginePromise = null;
/** Resolved engine modules, set once loadEngine() has finished. */
let E = null;
function loadEngine() {
  enginePromise ??= Promise.all([
    import('./engine/world.js'), import('./engine/renderer.js'), import('./engine/scatter.js'), import('./engine/gallery/birds.js'),
    import('./ui/gallery-ui.js'), import('./ui/menu.js'), import('./ui/walk-hint.js'), import('./engine/shaders/topo.js'),
    import('./engine/transition/index.js'),
  ]).then(([world, renderer, scatter, birds, galleryUi, menu, walkHint, topo, transition]) => {
    E = { ...world, ...renderer, ...scatter, ...birds, ...galleryUi, ...menu, ...walkHint, ...topo, ...transition };
    return E;
  });
  return enginePromise;
}
// Hover / focus on a map plate warms the engine chunk together with the trail chunk (home.js prefetches the latter).
const warm = (e) => { if (e.target instanceof Element && e.target.closest('.trail-plate')) loadEngine(); };
document.addEventListener('pointerover', warm, { passive: true });
document.addEventListener('focusin', warm);

const TOUR_KEY = 'birding-trails.tour';
function getTourPref(isTouch) {
  try { const v = localStorage.getItem(TOUR_KEY); if (v === 'on' || v === 'off') return v === 'on'; } catch { /* storage unavailable */ }
  return isTouch;
}
function saveTourPref(on) {
  try { localStorage.setItem(TOUR_KEY, on ? 'on' : 'off'); } catch { /* storage unavailable */ }
}

const app = document.getElementById('app');
let disposeCurrent = () => {};
let routeToken = 0;

/** @returns {{path: string, params: URLSearchParams}} parsed hash route. */
function parseRoute() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { path, params: new URLSearchParams(query) };
}

const BASE = import.meta.env.BASE_URL;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const nextFrame = () => new Promise((res) => requestAnimationFrame(() => res()));
const fetchJson = (path) => fetch(BASE + path).then((r) => (r.ok ? r.json() : null)).catch(() => null);

/**
 * Pending "enter the map" hand-off from the landing page: the full-screen stage that took over the card's map and a
 * promise that resolves once the card -> screen morph has finished (the heavy world build waits for it).
 * @type {{id: string, stage: ReturnType<typeof createMapStage>, done: Promise<void>}|null}
 */
let entering = null;
/** Set while a trail is open: plays the reverse flight and view-transitions back to the card. @type {(() => Promise<void>)|null} */
let leaveToMap = null;

/**
 * Landing-page hook: "enter the map". Lifts the card, expands its map to full screen with the View Transitions API
 * (shared name `trail-map`; a FLIP-style rect animation where unsupported) and routes to the trail, whose canvas then
 * takes over from the stage image and dives in (see engine/transition).
 * @param {{id: string, topo?: string}} entry registry entry
 * @param {Element} plate the card's `figure.map-plate`
 * @param {number} [station] 1-based station to start in front of
 * @returns {Promise<void>}
 */
export async function enterTrailFromMap(entry, plate, station) {
  if (entering) return;
  const reduced = reducedMotion();
  const rect = plate.getBoundingClientRect();
  if (!reduced) { try { await plate.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.02)' }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished; } catch { /* cancelled */ } }
  let release;
  const done = new Promise((res) => { release = res; });
  const hash = '#/' + entry.id + (station ? `?at=${station}` : '');
  const swap = async () => {
    disposeCurrent();
    disposeCurrent = () => {};
    const stage = createMapStage(app, { plate });
    entering = { id: entry.id, stage, done };
    await stage.ready;
    window.location.hash = hash;
  };
  if (reduced || typeof document.startViewTransition === 'function') await withMapTransition(swap, reduced);
  else { await swap(); await entering.stage.fromRect(rect); } // FLIP fallback
  release();
}

/** @param {string} id @param {number} [station] 1-based station to start in front of ("ver na trilha") */
// Landing scroll position when the visitor left for a trail, restored when they come back to the home page.
let homeScroll = 0;
function goTrail(id, station) {
  homeScroll = window.scrollY;
  const entry = trails.find((tr) => tr.id === id);
  const plate = document.querySelector(`a.plate-link[href="#/${id}"] .map-plate`);
  const r = plate?.getBoundingClientRect();
  const visible = r && r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
  if (entry && visible && !document.body.classList.contains('clean')) enterTrailFromMap(entry, plate, station);
  else window.location.hash = '#/' + id + (station ? `?at=${station}` : '');
}
function goHome() { window.location.hash = '#/'; }

function message(text) {
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = '<p></p>';
  el.querySelector('p').textContent = text;
  app.appendChild(el);
  return () => el.remove();
}

/**
 * Debug route `#/<id>?topo=1[&contour=m]`: the trail from straight above as a paper map (the source of
 * `public/trails/<id>/topo.webp`, captured by scripts/topo.mjs). Publishes the projected layout on `window.__topo`.
 */
async function runTopoDebug(world, token, params) {
  const { buildTopoLayout, applyTopoStyle, topoUniforms, setTopoLineScale, setTopoCamera } = E;
  document.body.classList.add('clean');
  const layout = buildTopoLayout(world, { aspect: 1.6, width: 2400, contourStep: params.has('contour') ? +params.get('contour') || 4 : undefined });
  applyTopoStyle(layout.framing);
  topoUniforms.uTopoTrail.value = 0; // the dashed trail is the SVG overlay's job
  setTopoLineScale(topoUniforms.uTopoLine, layout.framing, world.canvas.width, world.canvas.height);
  world.setTopoMix(1);
  world.addUpdate(() => setTopoCamera(world.camera, layout.framing));
  await world.ready();
  await nextFrame();
  await nextFrame();
  if (token !== routeToken) return;
  window.__topo = layout;
  window.__topoReady = true;
}

async function route() {
  const token = ++routeToken;
  disposeCurrent();
  disposeCurrent = () => {};
  const { path, params } = parseRoute();

  if (path === '') {
    disposeCurrent = showHome(app, goTrail);
    if (homeScroll > 0) {
      // Sections fill in asynchronously (trail plates, featured photos): restore now and once more after they land.
      const y = homeScroll;
      homeScroll = 0;
      requestAnimationFrame(() => window.scrollTo(0, y));
      setTimeout(() => { if (token === routeToken) window.scrollTo(0, y); }, 600);
    }
    return;
  }
  const entry = trails.find((tr) => tr.id === path);
  if (!entry) {
    const rm = message(t('trail.notFound'));
    disposeCurrent = rm;
    setTimeout(goHome, 1500);
    return;
  }

  // Map hand-off: the stage (full-screen topo image) is already up when the visitor came from a card; a direct visit gets one too.
  const debugFrozen = ['view', 'station', 'fauna', 'bench', 'orbit'].some((k) => params.has(k));
  const topoDebug = params.get('topo') === '1';
  const freezeAt = params.has('transition') ? Math.min(1, Math.max(0, parseFloat(params.get('transition')) || 0)) : null;
  const useStage = !debugFrozen && !topoDebug && params.get('cover') !== '0' && !!entry.topo;
  let stage = null;
  if (entering?.id === path) { stage = entering.stage; }
  else if (useStage) stage = createMapStage(app, { src: BASE + entry.topo });
  const handoff = entering;
  entering = null;
  let stageGone = false;
  const dropStage = () => { if (!stageGone) { stageGone = true; stage?.dispose(); } };
  let removeLoading = null;
  if (!stage) removeLoading = message(t('trail.loading'));
  else stage.showProgress();
  const topoPathJson = entry.topoPath ? fetchJson(entry.topoPath) : Promise.resolve(null);
  let trail;
  try {
    [trail] = await Promise.all([entry.load().then((m) => m.default), loadEngine()]);
  } catch (err) {
    console.error(err);
    removeLoading?.();
    dropStage();
    disposeCurrent = message(t('trail.loadError'));
    return;
  }
  removeLoading?.();
  if (token !== routeToken) { dropStage(); return; } // route changed while loading
  disposeCurrent = dropStage;
  await handoff?.done; // let the card -> screen morph finish before the heavy build blocks the main thread
  await nextFrame();
  await nextFrame();
  if (token !== routeToken) return;

  const { createWorld, resolveQuality, setScatterQuality, loadBirds, createGalleryUI, createMenu, createWalkHint, createMapDive, buildTopoLayout } = E;
  const view = parseInt(params.get('view'), 10) || null;
  const station = parseInt(params.get('station'), 10) || null; // debug: stand in front of station N
  if (params.get('clean') === '1') document.body.classList.add('clean');
  const tourSpeed = parseFloat(params.get('tourSpeed')) || 1;   // debug: guided-tour time acceleration
  const benchOn = params.get('bench') === '1';
  const benchTime = benchOn ? Math.max(3, parseFloat(params.get('benchTime')) || 30) : 0; // debug: seconds of walk
  // Debug: ?fauna=<modelId>[&seed=N&angle=deg&elevation=deg&dist=k] shows one fauna model on a neutral spot (no stations).
  const faunaId = params.get('fauna');
  const fauna = faunaId ? { id: faunaId, seed: parseInt(params.get('seed'), 10) || 1, angle: parseFloat(params.get('angle')) || 0, elevation: parseFloat(params.get('elevation') ?? '12'), dist: parseFloat(params.get('dist')) || 1, shift: (params.get('shift') || '').split(',').map(Number) } : null;
  const birds = fauna ? [] : await loadBirds(trail.dataUrl);
  const quality = await resolveQuality(params.get('quality')); // forced > stored > heuristics + probe
  setScatterQuality(quality); // flora cell size, baking and LOD collapse follow the quality level
  if (token !== routeToken) return;
  const diveMode = topoDebug || freezeAt !== null || !debugFrozen; // every normal visit starts with the dive
  const world = createWorld(trail, app, {
    hold: diveMode, view, station, orbit: params.has('orbit') ? { deg: +params.get('orbit') || 0, dist: +params.get('orbitDist') || 3, elev: +(params.get('orbitElev') ?? 10) } : null, birds, fauna, tourSpeed, quality, bench: benchTime, dynamicResolution: params.get('dynres') !== '0',
  });
  disposeCurrent = () => { dropStage(); world.dispose(); };
  if (topoDebug) { await runTopoDebug(world, token, params); return; }
  const { tour, audio, controls } = world;
  const isTouch = world.touch;
  let ui = null;
  let menu = null;
  let hint = null;
  let arrived = !diveMode; // false while the map dive covers the scene
  let backing = false;
  let closed = false;
  let touringBeforeMenu = false;

  // Guided tour mode: default on touch devices, a persisted toggle on desktop.
  let tourMode = getTourPref(isTouch);
  const setTourMode = (on) => {
    tourMode = on;
    saveTourPref(on);
    if (on) { if (arrived && !ui?.modalOpen) tour.start(); } else tour.stop();
    menu?.refresh();
  };
  // No click gate: once the visitor has arrived a soft hint explains how to walk and disappears on the first movement.
  const onArrive = () => {
    arrived = true;
    if (!document.body.classList.contains('clean')) hint = createWalkHint(app, { touch: isTouch, tourOn: tour.active, controls });
    if (tourMode && diveMode) tour.start();
  };
  controls.on('lock', () => audio.start());
  // Esc while pointer-locked is consumed by the browser: it only releases the lock. That release (unless one of our own
  // dialogs caused it) is the cue to open the menu, so one Esc press = menu open.
  controls.on('unlock', () => { if (arrived && !closed && !backing && !ui?.modalOpen) menu?.open(); });
  // The first click into the scene (desktop) captures the mouse; browsers need a gesture for that, so nothing relocks by itself.
  const onCanvasClick = () => { if (!isTouch && arrived && !backing && !ui.modalOpen && !controls.locked) controls.lock(); };
  world.canvas.addEventListener('click', onCanvasClick);
  const onGesture = () => audio.start();
  window.addEventListener('pointerdown', onGesture, { once: true });
  window.addEventListener('keydown', onGesture, { once: true });

  ui = createGalleryUI(app, world.gallery, {
    controls,
    teleportTo: (i) => { tour.pause(); world.teleportTo(i); },
    isActive: () => arrived,
    onEscape: () => menu?.open(),
    onModalOpen: (kind) => {
      controls.setPaused?.(true);
      hint?.suppress(true);
      if (kind === 'menu') touringBeforeMenu = tour.active;
      if (kind !== 'photo') tour.pause();
    },
    onModalClose: (kind) => {
      controls.setPaused?.(false);
      hint?.suppress(false);
      // Closing the photo a tour stop opened sends the tour on after a short beat.
      if (kind === 'photo' && tour.state === 'dwell') setTimeout(() => { if (tour.state === 'dwell') tour.resume(); }, 600);
      if (kind === 'menu') {
        if (tourMode && tour.state === 'off') tour.start();
        else if (touringBeforeMenu && tour.state === 'paused') tour.resume();
      }
    },
  });
  menu = createMenu(app, {
    ui, world, isTouch,
    tourOn: () => tourMode,
    setTourOn: setTourMode,
    tourPaused: () => !tour.active,
    tourState: () => tour.state,
    toggleTourPause: () => { if (tour.active) tour.pause(); else if (tour.state === 'paused') tour.resume(); else tour.start(); },
    onBack: () => backToMap(),
    onHome: goHome,
  });
  tour.on('state', () => { menu.refresh(); hint?.setTourRunning(tour.active); });
  tour.on('stop', (st) => {
    if (st) ui.open(st.index);
    else { ui.close(); tour.resume(); } // dwell timed out
  });
  tour.on('end', () => {
    const note = document.createElement('div');
    note.className = 'g-hint g-toast';
    note.setAttribute('role', 'status');
    note.textContent = t('menu.tourEnd');
    app.appendChild(note);
    setTimeout(() => note.remove(), 8000);
  });
  const startAt = parseInt(params.get('at'), 10) || null; // from the landing page: begin in front of this station
  // Map dive: the canvas starts as the topo image (same framing), then flies down to the trailhead; the walking hint appears at the end.
  let dive = null;
  const showTrail = () => { document.body.classList.remove('map-diving'); onArrive(); };
  if (diveMode) {
    ensureMapStageStyle();
    document.body.classList.add('map-diving');
  }
  const diveSetup = diveMode ? (async () => {
    const saved = await topoPathJson;
    const framing = saved?.framing ?? buildTopoLayout(world).framing;
    const reduced = reducedMotion() || world.quality === 'low';
    dive = createMapDive(world, { framing, reduced, stage: stage ?? undefined, trailhead: startAt && world.stations[startAt - 1] ? world.gallery.poseFor(startAt - 1) : undefined });
    dive.set(0);
    window.__dive = dive;
    window.__diveFraming = framing;
    stage?.showProgress();
    await world.ready();
    await nextFrame();
    await nextFrame();
    if (token !== routeToken) return;
    stage?.hideProgress();
    if (freezeAt !== null) { dive.set(freezeAt); window.__transitionReady = true; return; }
    if (navigator.userActivation?.hasBeenActive) { audio.start(); audio.fadeIn?.(2.2); }
    await dive.enter();
    if (token !== routeToken) return;
    dropStage();
    showTrail();
  })() : null;
  void diveSetup;
  leaveToMap = async () => {
    if (!dive || dive.state !== 'walk' || backing) return;
    backing = true;
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.add('map-diving');
    const plateStage = stage && !stageGone ? stage : (stage = createMapStage(app, { src: BASE + entry.topo, data: await topoPathJson }));
    stageGone = false;
    plateStage.setCover(0);
    plateStage.setOverlay(0);
    await dive.leave();
    await withMapTransition(async () => {
      window.location.hash = '#/';
      for (let i = 0; i < 120 && !document.querySelector('.map-plate img'); i++) await nextFrame();
      document.querySelector('.map-plate')?.scrollIntoView({ block: 'center' });
      await nextFrame();
    }, reducedMotion());
    backing = false;
  };
  const backToMap = () => { if (leaveToMap && dive?.state === 'walk') leaveToMap(); else goHome(); };
  if (!diveMode && !topoDebug) onArrive(); // debug views stand still: hint right away (never with clean=1)

  if (startAt && !world.frozen) world.teleportTo(startAt - 1);
  if (station && params.get('open') === '1') ui.open(station - 1);
  if (params.get('notebook') === '1') ui.openNotebook();
  disposeCurrent = () => {
    document.body.classList.remove('clean', 'map-diving');
    dive?.dispose();
    dropStage();
    closed = true;
    world.canvas.removeEventListener('click', onCanvasClick);
    hint?.dispose();
    leaveToMap = null;
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
    menu.dispose();
    ui.dispose();
    world.dispose();
  };
}

window.addEventListener('hashchange', route);
route();
