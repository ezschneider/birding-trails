import { t } from '../i18n/index.js';

const QUALITIES = ['high', 'medium', 'low'];
const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Small settings icon, three sliders (line style, 24 px grid) for the touch "settings" button. */
function settingsIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = (d) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
  };
  p('M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1');
  p('M15 5v4M9 10v4M17 15v4');
  return svg;
}

/**
 * Settings dialog (quality, sound, guided tour, how to play, back to map / home). It opens ONLY with Esc (desktop) or the
 * small gear button (touch); there is no persistent menu. Also owns the guided-tour pause button in the HUD.
 * @param {HTMLElement} root
 * @param {{
 *  ui: ReturnType<typeof import('./gallery-ui.js').createGalleryUI>,
 *  world: {audio: any, quality: string, setQuality: (q: string) => void},
 *  isTouch: boolean,
 *  tourOn: () => boolean,
 *  setTourOn: (on: boolean) => void,
 *  tourPaused: () => boolean,
 *  toggleTourPause: () => void,
 *  onBack: () => void,
 *  onHome: () => void
 * }} o
 * @returns {{open: () => void, refresh: () => void, dispose: () => void}}
 */
export function createMenu(root, { ui, world, isTouch, tourOn, setTourOn, tourPaused, tourState, toggleTourPause, onBack, onHome }) {
  const tourBtn = el('button', 'g-btn g-tour-btn');
  tourBtn.type = 'button';
  ui.hud.append(tourBtn);
  let gearBtn = null;
  if (isTouch) {
    gearBtn = el('button', 'g-btn g-gear');
    gearBtn.type = 'button';
    gearBtn.setAttribute('aria-haspopup', 'dialog');
    gearBtn.setAttribute('aria-label', t('menu.open'));
    gearBtn.appendChild(settingsIcon());
    gearBtn.addEventListener('click', open);
    ui.hud.append(gearBtn);
  }

  function refresh() {
    const st = tourState ? tourState() : 'walking';
    tourBtn.hidden = !tourOn() || st === 'off' || st === 'done';
    tourBtn.textContent = tourPaused() ? t('menu.tourResume') : t('menu.tourPause');
  }
  tourBtn.addEventListener('click', () => { toggleTourPause(); refresh(); });
  refresh();

  function open() {
    if (ui.modalKind === 'menu') return;
    const node = el('div', 'g-modal menu');
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    node.setAttribute('aria-labelledby', 'menu-title');
    const panel = el('div', 'nb-panel');
    const close = el('button', 'g-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', t('gallery.close'));
    close.addEventListener('click', () => ui.closeModal());
    const h = el('h2', 'nb-title', t('menu.title'));
    h.id = 'menu-title';
    panel.appendChild(h);

    panel.appendChild(el('h3', 'menu-h', t('menu.quality')));
    const seg = el('div', 'menu-seg');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', t('menu.quality'));
    for (const q of QUALITIES) {
      const b = el('button', 'menu-opt', t('menu.q.' + q));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(q === world.quality));
      b.addEventListener('click', () => { if (q !== world.quality) world.setQuality(q); });
      seg.appendChild(b);
    }
    panel.append(seg, el('p', 'menu-note', t('menu.qualityNote')));

    const rows = el('div', 'menu-rows');
    const toggle = (label, get, set) => {
      const row = el('div', 'menu-row');
      const b = el('button', 'menu-switch');
      b.type = 'button';
      b.setAttribute('role', 'switch');
      const lab = el('span', 'menu-row-l', label);
      lab.id = 'menu-sw-' + rows.children.length;
      b.setAttribute('aria-labelledby', lab.id);
      const paint = () => { b.textContent = get() ? t('menu.on') : t('menu.off'); b.setAttribute('aria-checked', String(!!get())); };
      b.addEventListener('click', () => { set(!get()); paint(); refresh(); });
      paint();
      row.append(lab, b);
      rows.appendChild(row);
    };
    toggle(t('menu.sound'), () => world.audio.enabled, (v) => world.audio.setEnabled(v));
    toggle(t('menu.tour'), tourOn, setTourOn);
    panel.appendChild(rows);

    panel.appendChild(el('h3', 'menu-h', t('menu.howTo')));
    panel.appendChild(el('p', 'menu-howto', t(isTouch ? 'menu.howToTouch' : 'menu.howToDesktop')));

    const actions = el('div', 'menu-actions');
    // Primary action resumes the walk (same as Esc); the quiet link leaves the trail back to its map on the landing page.
    const resume = el('button', 'menu-back', t('menu.resume'));
    resume.type = 'button';
    resume.addEventListener('click', () => ui.closeModal());
    const leave = el('button', 'menu-home', t('menu.leaveTrail'));
    leave.type = 'button';
    leave.addEventListener('click', () => { ui.closeModal(false); onBack(); });
    actions.append(resume, leave);
    panel.append(actions, close);

    node.appendChild(panel);
    node.addEventListener('click', (e) => { if (e.target === node) ui.closeModal(); });
    ui.showModal(node, 'menu');
  }

  return { open, refresh, dispose() { tourBtn.remove(); gearBtn?.remove(); } };
}
