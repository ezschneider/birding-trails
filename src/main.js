import './style.css';
import { t } from './i18n/index.js';
import { trails } from './trails/index.js';
import { showHome } from './ui/home.js';
import { createIntro } from './ui/intro.js';
import { createWorld } from './engine/world.js';

const app = document.getElementById('app');
let disposeCurrent = () => {};
let routeToken = 0;

/** @returns {{path: string, params: URLSearchParams}} parsed hash route. */
function parseRoute() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { path, params: new URLSearchParams(query) };
}

/** @param {string} id */
function goTrail(id) { window.location.hash = '#/' + id; }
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
  const world = createWorld(trail, app, { view });
  let intro = null;
  if (!world.frozen) {
    intro = createIntro(app, {
      title: t(trail.titleKey),
      onEnter: () => world.controls.lock(),
      onBack: goHome,
    });
    world.controls.on('lock', () => intro.hide());
    world.controls.on('unlock', () => intro.show());
  }
  disposeCurrent = () => {
    intro?.dispose();
    world.dispose();
  };
}

window.addEventListener('hashchange', route);
route();
