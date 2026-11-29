import { t } from '../i18n/index.js';

const QUALITIES = ['high', 'medium', 'low'];

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

/**
 * In-trail menu (quality, sound, guided tour, how to play, back home) and the HUD buttons that open it.
 * @param {HTMLElement} root
 * @param {{
 *  ui: ReturnType<typeof import('./gallery-ui.js').createGalleryUI>,
 *  world: {audio: any, quality: string, setQuality: (q: string) => void},
 *  isTouch: boolean,
 *  tourOn: () => boolean,
 *  setTourOn: (on: boolean) => void,
 *  tourPaused: () => boolean,
 *  toggleTourPause: () => void,
 *  onBack: () => void
 * }} o
 * @returns {{open: () => void, refresh: () => void, dispose: () => void}}
 */
export function createMenu(root, { ui, world, isTouch, tourOn, setTourOn, tourPaused, toggleTourPause, onBack }) {
  const menuBtn = el('button', 'g-nb-btn g-menu-btn', t('menu.title'));
  menuBtn.type = 'button';
  menuBtn.setAttribute('aria-haspopup', 'dialog');
  const tourBtn = el('button', 'g-nb-btn g-tour-btn');
  tourBtn.type = 'button';
  ui.hud.append(tourBtn, menuBtn);

  function refresh() {
    tourBtn.hidden = !tourOn();
    tourBtn.textContent = tourPaused() ? t('menu.tourResume') : t('menu.tourPause');
  }
  tourBtn.addEventListener('click', () => { toggleTourPause(); refresh(); });
  refresh();

  function open() {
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
    panel.appendChild(seg);
    panel.appendChild(el('p', 'nb-help', t('menu.qualityNote')));

    const toggle = (label, get, set) => {
      const b = el('button', 'menu-toggle');
      b.type = 'button';
      const paint = () => { b.textContent = `${label}: ${get() ? t('menu.on') : t('menu.off')}`; b.setAttribute('aria-pressed', String(get())); };
      b.addEventListener('click', () => { set(!get()); paint(); refresh(); });
      paint();
      return b;
    };
    panel.appendChild(toggle(t('menu.sound'), () => world.audio.enabled, (v) => world.audio.setEnabled(v)));
    panel.appendChild(toggle(t('menu.tour'), tourOn, setTourOn));

    panel.appendChild(el('h3', 'menu-h', t('menu.howTo')));
    panel.appendChild(el('p', 'menu-howto', t(isTouch ? 'menu.howToTouch' : 'menu.howToDesktop')));
    const back = el('button', 'btn menu-back', t('trail.backHome'));
    back.type = 'button';
    back.addEventListener('click', () => { ui.closeModal(false); onBack(); });
    panel.appendChild(back);

    node.append(panel, close);
    node.addEventListener('click', (e) => { if (e.target === node) ui.closeModal(); });
    ui.showModal(node, 'menu');
  }
  menuBtn.addEventListener('click', open);

  return { open, refresh, dispose() { menuBtn.remove(); tourBtn.remove(); } };
}
