import './style.css';
import { t } from './i18n/index.js';
import { trails } from './trails/index.js';
import { showHome } from './ui/home.js';
import { createIntro } from './ui/intro.js';
import { createWorld } from './engine/world.js';
import { resolveQuality } from './engine/renderer.js';
import { setScatterQuality } from './engine/scatter.js';
import { loadBirds } from './engine/gallery/birds.js';
import { createGalleryUI } from './ui/gallery-ui.js';
import { createMenu } from './ui/menu.js';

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

/** @param {string} id @param {number} [station] 1-based station to start in front of ("ver na trilha") */
function goTrail(id, station) { window.location.hash = '#/' + id + (station ? `?at=${station}` : ''); }
function goHome() { window.location.hash = '#/'; }

function message(text) {
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = '<p></p>';
  el.querySelector('p').textContent = text;
  app.appendChild(el);
  return () => el.remove();
}

async function route() {
  const token = ++routeToken;
  disposeCurrent();
  disposeCurrent = () => {};
  const { path, params } = parseRoute();

  if (path === '') {
    disposeCurrent = showHome(app, goTrail);
    return;
  }
  const entry = trails.find((tr) => tr.id === path);
  if (!entry) {
    const rm = message(t('trail.notFound'));
    disposeCurrent = rm;
    setTimeout(goHome, 1500);
    return;
  }

  const removeLoading = message(t('trail.loading'));
  let trail;
  try {
    trail = (await entry.load()).default;
  } catch (err) {
    console.error(err);
    removeLoading();
    disposeCurrent = message(t('trail.loadError'));
    return;
  }
  removeLoading();
  if (token !== routeToken) return; // route changed while loading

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
  const world = createWorld(trail, app, {
    view, station, orbit: params.has('orbit') ? { deg: +params.get('orbit') || 0, dist: +params.get('orbitDist') || 3, elev: +(params.get('orbitElev') ?? 10) } : null, birds, fauna, tourSpeed, quality, bench: benchTime, dynamicResolution: params.get('dynres') !== '0',
  });
  const { tour, audio, controls } = world;
  const isTouch = world.touch;
  let intro = null;
  let ui = null;
  let menu = null;

  // Guided tour mode: default on touch devices, a persisted toggle on desktop.
  let tourMode = getTourPref(isTouch);
  const setTourMode = (on) => {
    tourMode = on;
    saveTourPref(on);
    if (on) { if (intro && !intro.visible) tour.start(); else if (!intro) tour.start(); } else tour.stop();
    menu?.refresh();
  };
  const begin = () => {
    audio.start();
    if (tourMode && (tour.state === 'off' || tour.state === 'done')) tour.start();
    else if (tourMode && tour.state === 'paused') tour.resume();
  };

  if (!world.frozen) {
    intro = createIntro(app, {
      title: t(trail.titleKey),
      touch: isTouch,
      onEnter: () => { if (isTouch) { intro.hide(); begin(); } else controls.lock(); },
      onBack: goHome,
      onMenu: () => menu?.open(),
    });
    controls.on('lock', () => { intro.hide(); begin(); });
    // A gallery modal releases pointer lock on purpose: the intro must not pop up for it.
    controls.on('unlock', () => { if (!ui?.modalOpen) { tour.pause(); intro.show(); } });
  }
  const onGesture = () => audio.start();
  window.addEventListener('pointerdown', onGesture, { once: true });
  window.addEventListener('keydown', onGesture, { once: true });

  ui = createGalleryUI(app, world.gallery, {
    controls,
    teleportTo: (i) => { tour.pause(); world.teleportTo(i); },
    isActive: () => !intro || !intro.visible,
    onRelockFailed: () => intro?.show(),
    onModalOpen: (kind) => { if (kind !== 'photo') tour.pause(); },
    onModalClose: (kind) => {
      // Closing the photo a tour stop opened sends the tour on after a short beat.
      if (kind === 'photo' && tour.state === 'dwell') setTimeout(() => { if (tour.state === 'dwell') tour.resume(); }, 600);
    },
  });
  menu = createMenu(app, {
    ui, world, isTouch,
    tourOn: () => tourMode,
    setTourOn: setTourMode,
    tourPaused: () => !tour.active,
    toggleTourPause: () => { if (tour.active) tour.pause(); else if (tour.state === 'paused') tour.resume(); else tour.start(); },
    onBack: goHome,
  });
  tour.on('state', () => menu.refresh());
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
  if (startAt && !world.frozen) world.teleportTo(startAt - 1);
  if (station && params.get('open') === '1') ui.open(station - 1);
  if (params.get('notebook') === '1') ui.openNotebook();
  disposeCurrent = () => {
    document.body.classList.remove('clean');
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
    menu.dispose();
    ui.dispose();
    intro?.dispose();
    world.dispose();
  };
}

window.addEventListener('hashchange', route);
route();
