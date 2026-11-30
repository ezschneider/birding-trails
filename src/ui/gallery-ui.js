import { t } from '../i18n/index.js';

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' });
const SVG_NS = 'http://www.w3.org/2000/svg';
// Tiny line icons per animal kind (24 px grid): the first path of 'bird' is filled.
const ICONS = {
  bird: ['M3 18c1-5 5-9 10-9l3-4 1 3h4l-3 3c0 5-4 9-9 9H3z', 'M3 18l-1.5 3'],
  reptile: ['M2 17c4 1 6-3 9-3h4c2 0 3-2 4-4l2-2', 'M8 14l-2 4M13 14l-1.5 4M16 13l2 4'],
};

/** @param {string} iso YYYY-MM-DD @returns {string} e.g. "14 de agosto de 2025" (input returned when unparsable) */
function formatDate(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return Number.isNaN(d.getTime()) ? iso : dateFormat.format(d);
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Small decorative icon for an animal kind (bird when unknown). */
function kindIcon(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'kind-icon');
  svg.setAttribute('aria-hidden', 'true');
  const known = !!ICONS[kind];
  const paths = known ? ICONS[kind] : ICONS.bird;
  paths.forEach((d, i) => {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', (!known || kind === 'bird') && i === 0 ? 'currentColor' : 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.8');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
  });
  return svg;
}

const kindLabel = (kind) => t('gallery.kind.' + (kind || 'bird'));

/**
 * Gallery HUD: proximity info card (with the "see photo" prompt), notebook button, framed-print overlay and field
 * notebook. Modals release pointer lock, trap focus, and give focus back when closed.
 * @param {HTMLElement} root
 * @param {ReturnType<typeof import('../engine/gallery/index.js').createGallery>} gallery
 * @param {{
 *  controls: {locked: boolean, lock: () => void},
 *  teleportTo: (i: number) => void,
 *  isActive: () => boolean,
 *  onRelockFailed?: () => void
 * }} opts isActive: false while the intro screen covers the scene
 * @returns {{open: (i: number) => void, openNotebook: () => void, close: () => void, readonly modalOpen: boolean, dispose: () => void}}
 */
export function createGalleryUI(root, gallery, { controls, teleportTo, isActive, onRelockFailed, onModalClose, onModalOpen }) {
  const stations = gallery.stations;
  const total = stations.length;
  let modal = null; // { kind, el, returnFocus, wasLocked }
  let near = null;

  // --- HUD -----------------------------------------------------------------------------------------------------
  const hud = el('div', 'g-hud');
  const nbBtn = el('button', 'g-nb-btn');
  nbBtn.type = 'button';
  hud.appendChild(nbBtn);

  // Info card ("ficha"): non-modal, never takes focus; the "see photo" prompt button lives inside it.
  const card = el('aside', 'g-card');
  card.hidden = true;
  card.setAttribute('role', 'region');
  card.setAttribute('aria-live', 'polite');
  card.setAttribute('aria-label', t('gallery.cardLabel'));
  const cardBody = el('div', 'gc-body');
  const prompt = el('button', 'g-prompt');
  prompt.type = 'button';
  prompt.hidden = true;
  card.append(cardBody, prompt);
  let cardHideTimer = 0;
  let cardFor = null;

  const hintEl = el('div', 'g-hint', t('gallery.lookUp'));
  hintEl.hidden = true;
  hintEl.setAttribute('role', 'status');
  root.append(hud, card, hintEl);

  function refreshHud() {
    const seen = gallery.seenCount;
    nbBtn.textContent = `${t('gallery.notebook')} ${seen}/${total}`;
    nbBtn.setAttribute('aria-label', t('gallery.notebookOpen', { seen, total }));
    hud.hidden = total === 0;
  }
  refreshHud();
  nbBtn.addEventListener('click', () => openNotebook());
  prompt.addEventListener('click', () => { if (near) open(near.index); });

  function fillCard(b) {
    cardBody.textContent = '';
    const kind = el('div', 'gc-kind');
    kind.append(kindIcon(b.kind), el('span', '', kindLabel(b.kind)));
    cardBody.append(kind, el('h2', 'gc-name', b.commonName), el('p', 'gc-sci sci', b.scientificName));
    if (b.conservation) {
      const c = el('p', 'gc-cons');
      c.append(el('span', 'gc-cons-l', t('gallery.status') + ': '), document.createTextNode(b.conservation));
      cardBody.appendChild(c);
    }
    if (b.facts?.length) {
      cardBody.appendChild(el('h3', 'gc-h', t('gallery.facts')));
      const ul = el('ul', 'gc-facts');
      for (const f of b.facts) ul.appendChild(el('li', '', f));
      cardBody.appendChild(ul);
    }
    const meta = [b.location, b.date ? formatDate(b.date) : ''].filter(Boolean).join(' · ');
    if (meta) cardBody.appendChild(el('p', 'gc-meta', meta));
    prompt.textContent = t('gallery.prompt');
    prompt.setAttribute('aria-label', `${t('gallery.prompt')}: ${b.commonName}`);
  }

  function refreshPrompt() {
    const show = !!near && !modal && isActive();
    clearTimeout(cardHideTimer);
    if (show) {
      if (cardFor !== near) { fillCard(near.bird); cardFor = near; }
      card.hidden = false;
      prompt.hidden = false;
      void card.offsetWidth; // let the slide-in transition start from the hidden state
      card.classList.add('show');
    } else {
      card.classList.remove('show');
      cardHideTimer = setTimeout(() => { card.hidden = true; prompt.hidden = true; cardFor = null; }, 320);
    }
  }
  let hintSt = null;
  gallery.on('near', (n, h) => { near = n; hintSt = h; hintEl.hidden = !(h && !n) || !!modal; refreshPrompt(); });
  gallery.on('seen', () => { refreshHud(); if (modal?.kind === 'notebook') renderNotebook(modal.el); });

  // --- Modal plumbing ------------------------------------------------------------------------------------------
  function openModal(kind, node) {
    if (modal) closeModal(false);
    const wasLocked = controls.locked;
    modal = { kind, el: node, returnFocus: document.activeElement, wasLocked };
    onModalOpen?.(kind);
    if (wasLocked) document.exitPointerLock?.();
    root.appendChild(node);
    hintEl.hidden = true;
    refreshPrompt();
    const first = node.querySelector(FOCUSABLE);
    first?.focus();
  }

  /** @param {boolean} relock request pointer lock again if it was active before */
  function closeModal(relock = true) {
    if (!modal) return;
    const { el: node, returnFocus, wasLocked, kind } = modal;
    modal = null;
    node.remove();
    if (returnFocus && document.contains(returnFocus) && !wasLocked) returnFocus.focus?.();
    else document.activeElement?.blur?.();
    refreshPrompt();
    hintEl.hidden = !(hintSt && !near);
    onModalClose?.(kind);
    if (relock && wasLocked) {
      controls.lock();
      setTimeout(() => { if (!controls.locked) onRelockFailed?.(); }, 350);
    }
  }

  function trapTab(e, node) {
    const items = [...node.querySelectorAll(FOCUSABLE)].filter((n) => !n.hidden && n.offsetParent !== null);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  }

  function onKeyDown(e) {
    if (e.repeat) return;
    if (modal) {
      if (e.code === 'Escape') { e.preventDefault(); closeModal(); }
      else if (e.code === 'Tab' && modal.kind === 'notebook' && !e.shiftKey && document.activeElement === document.body) { e.preventDefault(); closeModal(); }
      else if (e.code === 'Tab') trapTab(e, modal.el);
      return;
    }
    if (!isActive()) return;
    if (e.code === 'KeyE' && near) { e.preventDefault(); open(near.index); }
    else if (e.code === 'Tab') { e.preventDefault(); openNotebook(); }
  }
  window.addEventListener('keydown', onKeyDown, true);

  // --- Framed print overlay ------------------------------------------------------------------------------------
  /** Gallery-label rows: camera data, then date and place. Empty values are skipped. */
  function printRows(b) {
    const c = b.camera ?? {};
    const date = b.date ? formatDate(b.date) : c.dateTaken ? formatDate(c.dateTaken) : '';
    return [
      ['camera', c.camera], ['lens', c.lens], ['focalLength', c.focalLength], ['aperture', c.aperture],
      ['shutter', c.shutter], ['iso', c.iso?.replace(/^ISO\s*/i, '')], ['date', date], ['place', b.location],
    ].filter(([, v]) => v);
  }

  function open(i) {
    const st = stations[i];
    if (!st) return;
    const b = st.bird;
    const node = el('div', 'g-modal po');
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    node.setAttribute('aria-labelledby', 'po-title');
    const frame = el('figure', 'pf');
    const mat = el('div', 'pf-mat');
    const close = el('button', 'g-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', t('gallery.close'));
    const wrap = el('div', 'po-img');
    const img = el('img');
    img.alt = t('gallery.photoAlt', { name: b.commonName });
    img.addEventListener('load', () => {
      if (img.naturalWidth && !img.dataset.ar) { img.dataset.ar = '1'; node.style.setProperty('--ar', String(img.naturalWidth / img.naturalHeight)); }
    });
    img.src = b.thumbUrl; // shown immediately (blurry) until the full photo arrives
    img.decoding = 'async';
    wrap.appendChild(img);
    // The right border of the mat: name and camera data like a gallery label (below the photo on narrow screens).
    const cap = el('figcaption', 'pf-info');
    const h = el('h2', 'po-title', b.commonName);
    h.id = 'po-title';
    cap.append(h, el('p', 'po-sci sci', b.scientificName), el('hr', 'pf-rule'));
    const dl = el('dl', 'pf-data');
    for (const [key, value] of printRows(b)) {
      const row = el('div', 'pf-row');
      row.append(el('dt', '', t('gallery.' + key)), el('dd', '', value));
      dl.appendChild(row);
    }
    if (dl.children.length) cap.appendChild(dl);
    if (b.note) cap.appendChild(el('p', 'po-note', b.note));
    mat.append(wrap, cap);
    frame.appendChild(mat);
    node.append(frame, close);
    node.addEventListener('click', (e) => { if (!e.target.closest('.pf, .g-close')) closeModal(); });
    close.addEventListener('click', () => closeModal());
    openModal('photo', node);
    gallery.markSeen(i);
    const full = new Image();
    full.decoding = 'async';
    full.onload = () => { if (modal?.el === node) { img.src = b.fullUrl; img.dataset.full = '1'; } };
    full.src = b.fullUrl;
  }

  // --- Field notebook ------------------------------------------------------------------------------------------
  function renderNotebook(node) {
    const list = node.querySelector('ul');
    const focusIdx = [...list.children].findIndex((li) => li.contains(document.activeElement));
    list.textContent = '';
    stations.forEach((st, i) => {
      const seen = gallery.isSeen(i);
      const li = el('li');
      const btn = el('button', 'nb-entry' + (seen ? ' seen' : ''));
      btn.type = 'button';
      btn.setAttribute('aria-label', `${st.bird.commonName}, ${seen ? t('gallery.seen') : t('gallery.missing')}. ${t('gallery.goTo', { name: st.bird.commonName })}`);
      const img = el('img');
      img.alt = '';
      img.src = st.bird.thumbUrl;
      img.loading = 'lazy';
      const txt = el('span', 'nb-text');
      const name = el('span', 'nb-name');
      name.append(kindIcon(st.bird.kind), document.createTextNode(st.bird.commonName));
      txt.appendChild(name);
      txt.appendChild(el('span', 'nb-sci sci', st.bird.scientificName));
      const status = el('span', 'nb-status', seen ? '✓ ' + t('gallery.seen') : t('gallery.missing'));
      btn.append(img, txt, status);
      btn.addEventListener('click', () => {
        closeModal(false);
        teleportTo(i);
        if (lastWasLocked) { controls.lock(); setTimeout(() => { if (!controls.locked) onRelockFailed?.(); }, 350); }
      });
      li.appendChild(btn);
      list.appendChild(li);
    });
    node.querySelector('.nb-summary').textContent = t('gallery.notebookSummary', { seen: gallery.seenCount, total });
    if (focusIdx >= 0) list.children[focusIdx]?.querySelector('button')?.focus();
  }
  let lastWasLocked = false;

  function openNotebook() {
    if (modal?.kind === 'notebook') { closeModal(); return; }
    const node = el('div', 'g-modal nb');
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    node.setAttribute('aria-labelledby', 'nb-title');
    const panel = el('div', 'nb-panel');
    const close = el('button', 'g-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', t('gallery.close'));
    const h = el('h2', 'nb-title', t('gallery.notebook'));
    h.id = 'nb-title';
    panel.append(h, el('p', 'nb-summary'), el('p', 'nb-help', t('gallery.notebookHelp')), el('ul', 'nb-list'));
    node.append(panel, close);
    node.addEventListener('click', (e) => { if (e.target === node) closeModal(); });
    close.addEventListener('click', () => closeModal());
    lastWasLocked = controls.locked;
    renderNotebook(node);
    openModal('notebook', node);
  }

  return {
    open,
    openNotebook,
    close: () => closeModal(),
    /** Shows a custom dialog node (menu) with the same focus / pointer-lock handling. */
    showModal(node, kind = 'menu') { openModal(kind, node); },
    closeModal: (relock = true) => closeModal(relock),
    hud,
    prompt,
    get modalOpen() { return !!modal; },
    refresh() { refreshHud(); refreshPrompt(); },
    dispose() {
      window.removeEventListener('keydown', onKeyDown, true);
      clearTimeout(cardHideTimer);
      modal?.el.remove();
      modal = null;
      hud.remove(); card.remove(); hintEl.remove();
    },
  };
}
