import { t } from '../i18n/index.js';

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' });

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

/**
 * Gallery HUD: proximity prompt, notebook button, photo overlay and field notebook.
 * Modals release pointer lock, trap focus, and give focus back when closed.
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
  const prompt = el('button', 'g-prompt');
  prompt.type = 'button';
  prompt.hidden = true;
  const hintEl = el('div', 'g-hint', t('gallery.lookUp'));
  hintEl.hidden = true;
  hintEl.setAttribute('role', 'status');
  root.append(hud, prompt, hintEl);

  function refreshHud() {
    const seen = gallery.seenCount;
    nbBtn.textContent = `${t('gallery.notebook')} ${seen}/${total}`;
    nbBtn.setAttribute('aria-label', t('gallery.notebookOpen', { seen, total }));
    hud.hidden = total === 0;
  }
  refreshHud();
  nbBtn.addEventListener('click', () => openNotebook());
  prompt.addEventListener('click', () => { if (near) open(near.index); });

  function refreshPrompt() {
    const show = !!near && !modal && isActive();
    prompt.hidden = !show;
    if (show) {
      prompt.textContent = t('gallery.prompt');
      prompt.setAttribute('aria-label', `${t('gallery.prompt')}: ${near.bird.commonName}`);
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

  // --- Photo overlay -------------------------------------------------------------------------------------------
  function open(i) {
    const st = stations[i];
    if (!st) return;
    const b = st.bird;
    const node = el('div', 'g-modal po');
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    node.setAttribute('aria-labelledby', 'po-title');
    const card = el('figure', 'po-card');
    const close = el('button', 'g-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', t('gallery.close'));
    const wrap = el('div', 'po-img');
    const img = el('img');
    img.alt = t('gallery.photoAlt', { name: b.commonName });
    img.addEventListener('load', () => { if (img.naturalWidth && !img.dataset.ar) { img.dataset.ar = '1'; wrap.style.setProperty('--ar', String(img.naturalWidth / img.naturalHeight)); } });
    img.src = b.thumbUrl; // shown immediately (blurry) until the full photo arrives
    img.decoding = 'async';
    wrap.appendChild(img);
    const cap = el('figcaption', 'po-cap');
    const h = el('h2', 'po-title', b.commonName);
    h.id = 'po-title';
    cap.appendChild(h);
    cap.appendChild(el('p', 'po-sci', b.scientificName)).classList.add('sci');
    const meta = [b.location, b.date ? formatDate(b.date) : ''].filter(Boolean).join(' · ');
    if (meta) cap.appendChild(el('p', 'po-meta', meta));
    if (b.note) cap.appendChild(el('p', 'po-note', b.note));
    card.append(wrap, cap);
    node.append(card, close);
    node.addEventListener('click', (e) => {
      if (e.target.closest('figcaption, .g-close')) return;
      if (e.target === img && img.naturalWidth) {
        // The <img> box is letterboxed (object-fit: contain): only taps on the drawn picture keep it open.
        const r = img.getBoundingClientRect();
        const k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
        const w = img.naturalWidth * k, h = img.naturalHeight * k;
        if (Math.abs(e.clientX - (r.left + r.width / 2)) <= w / 2 && Math.abs(e.clientY - (r.top + r.height / 2)) <= h / 2) return;
      }
      closeModal();
    });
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
      txt.appendChild(el('span', 'nb-name', st.bird.commonName));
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
      modal?.el.remove();
      modal = null;
      hud.remove(); prompt.remove(); hintEl.remove();
    },
  };
}
