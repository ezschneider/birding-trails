import { t } from '../i18n/index.js';

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' });

/** @param {string} iso YYYY-MM-DD @returns {string} e.g. "14 de agosto de 2025" (input returned when unparsable) */
export function formatDate(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return Number.isNaN(d.getTime()) ? iso : dateFormat.format(d);
}

/** Creates an element with an optional class and text. */
export function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

/** Typesets a raw EXIF lens name: "FE 200-600mm F5.6-6.3 G OSS" → "FE 200–600 mm f/5.6–6.3 G OSS". */
function prettyLens(s) {
  if (!s) return s;
  return s.replace(/(\d+)-(\d+)\s*mm/i, '$1–$2 mm').replace(/\bF(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)/, 'f/$1–$2');
}

/** Gallery-label rows: camera data, then date and place. Empty values are skipped. */
function printRows(b) {
  const c = b.camera ?? {};
  const date = b.date ? formatDate(b.date) : c.dateTaken ? formatDate(c.dateTaken) : '';
  return [
    ['camera', c.camera], ['lens', prettyLens(c.lens)], ['focalLength', c.focalLength], ['aperture', c.aperture],
    ['shutter', c.shutter], ['iso', c.iso?.replace(/^ISO\s*/i, '')], ['date', date], ['place', b.location],
  ].filter(([, v]) => v);
}

/**
 * Builds the framed-print overlay (wooden frame, mat, photo, gallery label) for one animal. The caller owns the modal
 * plumbing (focus, Esc, mounting); this only returns the dialog node.
 * @param {import('../engine/gallery/birds.js').Bird} b
 * @param {{onClose: () => void, extra?: HTMLElement|null}} opts extra: appended to the label (e.g. a link)
 * @returns {{node: HTMLElement, loadFull: (isAlive: () => boolean) => void}}
 */
export function buildPrintOverlay(b, { onClose, extra = null }) {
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
  if (extra) cap.appendChild(extra);
  mat.append(wrap, cap);
  frame.appendChild(mat);
  node.append(frame, close);
  node.addEventListener('click', (e) => { if (!e.target.closest('.pf, .g-close')) onClose(); });
  close.addEventListener('click', () => onClose());
  return {
    node,
    loadFull(isAlive) {
      const full = new Image();
      full.decoding = 'async';
      full.onload = () => { if (isAlive()) { img.src = b.fullUrl; img.dataset.full = '1'; } };
      full.src = b.fullUrl;
    },
  };
}
