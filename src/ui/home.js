import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/im-fell-english/latin-400-italic.css';
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-400-italic.css';
import './home.css';
import { t } from '../i18n/index.js';
import { trails } from '../trails/index.js';
import { loadBirds } from '../engine/gallery/birds.js';
import { el, formatDate, buildPrintOverlay } from './print-overlay.js';

const base = import.meta.env.BASE_URL;
const SVG_NS = 'http://www.w3.org/2000/svg';
const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const LINKS = {
  instagram: 'https://www.instagram.com/ezschwildlife/',
  wikiaves: 'https://www.wikiaves.com.br/perfil_fddc7401fa88fbc',
  email: 'mailto:ezequielschneiderr@gmail.com',
};
// Output sizes of scripts/thumbs.mjs for public/brand/* (never upscaled beyond the source width).
const BRAND = {
  about: { width: 960, height: 1200, widths: [640, 960] },
};
const EMAIL = 'ezequielschneiderr@gmail.com';

/** @param {string} path path relative to public/ */
export function assetUrl(path) {
  return base + path;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Builds a <picture> with AVIF / WebP / JPEG sources from a width list (`<dir><name>-<w>.<ext>`). */
function picture({ dir, name, widths, sizes, width, height, alt, className, loading, priority, media }) {
  const pic = el('picture');
  const src = (ext) => widths.map((w) => `${assetUrl(`${dir}${name}-${w}.${ext}`)} ${w}w`).join(', ');
  for (const [ext, type] of [['avif', 'image/avif'], ['webp', 'image/webp']]) {
    const s = el('source');
    s.type = type;
    s.srcset = src(ext);
    s.sizes = sizes;
    if (media) s.media = media;
    pic.appendChild(s);
  }
  const img = el('img', className);
  const last = widths[widths.length - 1];
  img.src = assetUrl(`${dir}${name}-${last}.jpg`);
  img.srcset = src('jpg');
  img.sizes = sizes;
  img.width = width;
  img.height = height;
  img.alt = alt;
  img.decoding = 'async';
  if (loading) img.loading = loading;
  if (priority) img.fetchPriority = 'high';
  pic.appendChild(img);
  return pic;
}

function fetchJson(path) {
  return fetch(assetUrl(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

/** Scrolls to a section and moves focus there (the hash is reserved for routing, so no real anchors). */
let smoothScroll = null; // set by the decor module (Lenis) once it has loaded

function jumpTo(target) {
  if (smoothScroll?.(target)) return;
  target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  target.focus({ preventScroll: true });
}

function anchorLink(className, text, target) {
  const a = el('a', className, text);
  a.href = '#' + target.id;
  a.addEventListener('click', (e) => { e.preventDefault(); jumpTo(target); });
  return a;
}

// --- Hero ------------------------------------------------------------------------------------------------------------
function buildHero(trailsSection, aboutSection) {
  const hero = el('header', 'hero');
  // Slot for the owner's ink sketch of himself photographing; the decor chunk (src/ui/decor) draws it in, together with
  // the hero branches and birds, so the heavy path data stays out of the entry chunk.
  const frame = el('div', 'hero-art');
  frame.setAttribute('role', 'img');
  frame.setAttribute('aria-label', t('home.hero.imageAlt'));
  const copy = el('div', 'hero-copy');
  const h1 = el('h1', 'hero-title');
  const [l1, l2] = t('home.hero.title').split('\n'); // i18n marks the preferred break with \n
  h1.append(el('span', 'hero-line', l1), ' ', el('span', 'hero-line', l2 ?? ''));
  const actions = el('div', 'hero-actions');
  actions.append(
    anchorLink('btn-paper', t('home.hero.cta'), trailsSection),
    anchorLink('link-quiet', t('home.hero.secondary'), aboutSection),
  );
  copy.append(h1, el('p', 'hero-sub', t('home.hero.subtitle')), actions);

  // Scroll cue: a thin hand-drawn contour line, not an arrow.
  const cue = anchorLink('scroll-cue', '', trailsSection);
  cue.tabIndex = -1; // the hero button already goes there; one tab stop is enough
  cue.setAttribute('aria-label', t('home.hero.scrollCue'));
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 120');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M12 0c-6 14 7 22 0 36s-7 20 0 32 6 18 0 30');
  const dot = document.createElementNS(SVG_NS, 'circle');
  dot.setAttribute('cx', '12'); dot.setAttribute('cy', '112'); dot.setAttribute('r', '3');
  svg.append(path, dot);
  cue.appendChild(svg);
  hero.append(frame, copy, cue);
  return hero;
}

// --- Trails: map plate + specimen label -----------------------------------------------------------------------------
function buildPlate(trail, birds, onSelect) {
  const name = t(trail.titleKey);
  const article = el('article', 'trail-plate');
  const href = '#/' + trail.id;
  const go = (e) => { e.preventDefault(); onSelect(trail.id); };

  const link = el('a', 'plate-link');
  link.href = href;
  link.tabIndex = -1; // the label below holds the keyboard-focusable link
  link.setAttribute('aria-hidden', 'true');
  const fig = el('figure', 'map-plate');
  fig.style.viewTransitionName = 'trail-map';
  const img = el('img', 'map-img');
  img.alt = '';
  img.width = 1600; img.height = 1000; // placeholder ratio until the image reports its own (stops layout shift)
  img.decoding = 'async';
  const useFallback = () => {
    if (img.dataset.fallback) return;
    img.dataset.fallback = '1';
    fig.classList.add('is-fallback'); // TEMPORARY: desaturated cover until topo.webp exists
    img.src = assetUrl(trail.cover);
  };
  img.addEventListener('error', useFallback);
  img.addEventListener('load', () => { if (img.naturalWidth) { img.width = img.naturalWidth; img.height = img.naturalHeight; } });
  if (trail.topo) img.src = assetUrl(trail.topo); else useFallback();
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'map-overlay');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  // The dashed trail and the station dots are baked into topo.webp (same shader look as the dive canvas): no overlay to fill.
  fig.append(img, svg, el('span', 'map-enter', t('trail.enter')));
  link.appendChild(fig);
  link.addEventListener('click', go);

  // The animals on this trail (only real photographed species: entries with a 3D model; example stations are left
  // out). Each one opens the trail at its viewing spot, so the visitor sees who they will meet before entering.
  const real = birds.map((bird, index) => ({ bird, index })).filter(({ bird }) => bird.model);
  const strip = el('ul', 'plate-species');
  strip.setAttribute('aria-label', t('home.trails.speciesStrip', { name }));
  real.forEach(({ bird, index }, n) => {
    const li = el('li', 'plate-sp');
    const a = el('a', 'plate-sp-link');
    a.href = `#/${trail.id}?station=${index + 1}`;
    a.dataset.station = String(index);
    a.setAttribute('aria-label', t('home.trails.meet', { name: bird.commonName }));
    a.addEventListener('click', (e) => { e.preventDefault(); onSelect(trail.id, index + 1); });
    const im = el('img', 'plate-sp-img');
    im.src = bird.thumbUrl;
    im.alt = '';
    im.loading = 'lazy';
    im.decoding = 'async';
    // Numbered like its station dot on the map; hyphens in compound names never break (Saíra-sete-cores).
    a.append(im, el('span', 'plate-sp-num', String(n + 1)), el('span', 'plate-sp-name', bird.commonName.replace(/-/g, '‑')));
    li.appendChild(a);
    strip.appendChild(li);
  });
  if (real.length) strip.classList.add('has-items');
  // Station numbers on the map (positions from topo-path.json, same space as topo.webp); hovering or focusing a
  // species rings its station.
  if (trail.topoPath && real.length) {
    fetchJson(trail.topoPath).then((data) => {
      if (!data?.stations) return;
      svg.setAttribute('viewBox', data.viewBox);
      const vbW = Number(data.viewBox.split(/\s+/)[2]) || 2400;
      const realIdx = new Map(real.map(({ index }, n) => [index, n]));
      data.stations.forEach((st, index) => {
        const g = document.createElementNS(SVG_NS, 'g');
        g.dataset.station = String(index);
        if (!realIdx.has(index)) {
          // Example stations without a real photo yet: their dot is drawn hollow ("a fotografar").
          g.setAttribute('class', 'map-todo');
          const c = document.createElementNS(SVG_NS, 'circle');
          c.setAttribute('cx', st.x); c.setAttribute('cy', st.y); c.setAttribute('r', '13');
          g.appendChild(c);
          svg.appendChild(g);
          return;
        }
        g.setAttribute('class', 'map-num');
        const ring = document.createElementNS(SVG_NS, 'circle');
        ring.setAttribute('class', 'map-ring');
        ring.setAttribute('cx', st.x); ring.setAttribute('cy', st.y); ring.setAttribute('r', '26');
        const tx = document.createElementNS(SVG_NS, 'text');
        // Label on the side away from the stream that runs down the middle of the map.
        const left = st.x > vbW / 2;
        tx.dataset.x = st.x; tx.dataset.y = st.y; tx.dataset.side = left ? '-1' : '1';
        tx.setAttribute('text-anchor', left ? 'end' : 'start');
        tx.textContent = String(realIdx.get(index) + 1);
        g.append(ring, tx);
        svg.appendChild(g);
      });
      // Numbers stay ~13 px on screen at any plate size (the SVG scales with the map).
      const fit = () => {
        const w = fig.clientWidth;
        if (!w) return;
        const u = vbW / w;
        svg.style.setProperty('--u', String(u));
        for (const tx of svg.querySelectorAll('.map-num text')) {
          tx.setAttribute('x', Number(tx.dataset.x) + Number(tx.dataset.side) * u * 10);
          tx.setAttribute('y', Number(tx.dataset.y) - u * 6);
        }
      };
      fit();
      new ResizeObserver(fit).observe(fig);
    });
    const ringOn = (e) => { const s = e.target.closest?.('.plate-sp-link')?.dataset.station; for (const g of svg.querySelectorAll('.map-num')) g.classList.toggle('is-on', g.dataset.station === s); };
    strip.addEventListener('pointerover', ringOn);
    strip.addEventListener('focusin', ringOn);
    strip.addEventListener('pointerleave', () => svg.querySelectorAll('.map-num').forEach((g) => g.classList.remove('is-on')));
    strip.addEventListener('focusout', () => svg.querySelectorAll('.map-num').forEach((g) => g.classList.remove('is-on')));
  }

  const label = el('div', 'specimen');
  label.append(el('h3', 'specimen-name', name));
  const dl = el('dl', 'specimen-data');
  const n = real.length;
  const km = trail.lengthKm.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  for (const [k, v] of [
    ['length', t('home.trails.card.lengthValue', { km })],
    ['species', t('home.trails.card.speciesPhotographed', { n })],
    ...(birds.length > n ? [['stops', t('home.trails.card.stopsValue', { total: birds.length, todo: birds.length - n })]] : []),
    ['region', t('home.trails.region')],
  ]) {
    const row = el('div', 'specimen-row');
    row.append(el('dt', '', t('home.trails.card.' + k)), el('dd', '', v));
    dl.appendChild(row);
  }
  const enter = el('a', 'btn-paper specimen-enter', t('trail.enter'));
  enter.href = href;
  enter.setAttribute('aria-label', t('home.trails.enter', { name }));
  enter.addEventListener('click', go);
  label.append(dl, enter, el('p', 'specimen-note', t('home.trails.walkNote')));
  article.append(link, label);
  if (real.length) article.append(strip);

  // Prefetch the trail chunk so the click feels instant (hover hooks for the map animation use .is-active).
  let prefetched = false;
  const activate = () => {
    article.classList.add('is-active');
    if (prefetched) return;
    prefetched = true;
    trail.load().catch(() => { prefetched = false; });
  };
  article.addEventListener('pointerenter', activate);
  article.addEventListener('focusin', activate);
  article.addEventListener('pointerleave', () => article.classList.remove('is-active'));
  article.addEventListener('focusout', (e) => { if (!article.contains(e.relatedTarget)) article.classList.remove('is-active'); });
  return article;
}

// --- Featured photos ------------------------------------------------------------------------------------------------
function buildFeatured(items, openPhoto) {
  const section = el('section', 'featured');
  section.setAttribute('aria-labelledby', 'featured-title');
  const h2 = el('h2', 'section-title', t('home.featured.title'));
  h2.id = 'featured-title';
  const list = el('div', 'featured-list');
  list.dataset.count = String(items.length);
  items.forEach((item, i) => {
    const { bird, size } = item;
    const portrait = size.height > size.width;
    const fig = el('figure', 'shot' + (portrait ? ' is-portrait' : ' is-landscape'));
    const btn = el('button', 'shot-btn');
    btn.type = 'button';
    btn.setAttribute('aria-label', t('home.featured.open', { name: bird.commonName }));
    const dir = bird.thumbUrl.replace(/[^/]*$/, '').slice(base.length);
    btn.appendChild(picture({
      dir, name: bird.id, widths: size.widths,
      sizes: portrait ? '(min-width: 900px) 34vw, 78vw' : '(min-width: 900px) 58vw, 100vw',
      width: size.width, height: size.height, alt: t('gallery.photoAlt', { name: bird.commonName }), className: 'shot-img', loading: 'lazy',
    }));
    btn.addEventListener('click', () => openPhoto(item, btn));
    const cap = el('figcaption', 'shot-cap');
    // Place and date on their own lines, so no separator ever dangles at a line end.
    const date = bird.date ? formatDate(bird.date) : '';
    const first = el('span', 'shot-name', bird.commonName);
    cap.append(first, ' · ', el('i', 'sci', bird.scientificName));
    if (bird.location) cap.append(el('br'), bird.location);
    if (date) cap.append(el('br'), date);
    fig.append(btn, cap);
    fig.style.setProperty('--i', String(i));
    list.appendChild(fig);
  });
  section.append(h2, list);
  return section;
}

// --- About, contact, footer ------------------------------------------------------------------------------------------
function buildAbout() {
  const section = el('section', 'about');
  section.id = 'sobre';
  section.tabIndex = -1;
  section.setAttribute('aria-labelledby', 'about-title');
  const as = BRAND.about;
  const fig = el('figure', 'about-photo');
  fig.appendChild(picture({
    dir: 'brand/out/', name: 'about-color', widths: as.widths, sizes: '(min-width: 900px) 38vw, 100vw',
    width: as.width, height: as.height, alt: t('home.about.imageAlt'), className: 'about-img', loading: 'lazy',
  }));
  const text = el('div', 'about-text');
  const h2 = el('h2', 'section-title', t('home.about.title'));
  h2.id = 'about-title';
  text.append(h2, el('p', 'about-body', t('home.about.body')), el('p', 'about-gear', t('home.about.gear')));
  section.append(fig, text);
  return section;
}

/** A quiet Instagram link ("Mais fotos: @ezschwildlife") in a typed line. */
function followLink(className, label) {
  const p = el('p', className);
  const a = el('a', '', label);
  a.href = LINKS.instagram;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  p.appendChild(a);
  return p;
}

function buildContact() {
  const section = el('section', 'contact');
  section.id = 'contato';
  section.tabIndex = -1;
  section.setAttribute('aria-labelledby', 'contact-title');
  const h2 = el('h2', 'section-title', t('home.contact.title'));
  h2.id = 'contact-title';
  const list = el('ul', 'contact-list');
  for (const [key, href, text] of [
    ['wikiaves', LINKS.wikiaves, t('home.contact.wikiavesNote')],
    ['email', LINKS.email, EMAIL],
  ]) {
    const li = el('li', 'contact-row');
    const a = el('a', 'contact-link', text);
    a.href = href;
    if (key !== 'email') { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    li.append(el('span', 'contact-key', t('home.contact.' + key)), a);
    list.appendChild(li);
  }
  // The notebook's last beat: an invitation to follow, where the tiê guide lands at the end of the page.
  const follow = el('a', 'follow-end', t('home.follow.end'));
  follow.href = LINKS.instagram;
  follow.target = '_blank';
  follow.rel = 'noopener noreferrer';
  section.append(h2, el('p', 'contact-body', t('home.contact.body')), list, follow);
  return section;
}

// --- Page ------------------------------------------------------------------------------------------------------------
/**
 * Renders the landing page into root: hero, trail map plates, featured photos, about and contact. Only the owner's
 * featured photos (birds.json `"featured": true`) are listed, with no fallback.
 * @param {HTMLElement} root
 * @param {(id: string) => void} onSelect enter a trail (also used for "ver na trilha")
 * @returns {() => void} dispose
 */
export function showHome(root, onSelect) {
  document.body.classList.add('is-home');
  const page = el('div', 'home');
  const main = el('main', 'home-main');

  const trailsSection = el('section', 'trails');
  trailsSection.id = 'trilhas';
  trailsSection.tabIndex = -1;
  trailsSection.setAttribute('aria-labelledby', 'trails-title');
  const th2 = el('h2', 'section-title', t('home.trails.title'));
  th2.id = 'trails-title';
  trailsSection.append(th2, el('p', 'section-intro', t('home.trails.intro')));
  const plates = el('div', 'trail-plates');
  trailsSection.append(plates, el('p', 'trails-soon', t('home.trails.soon')));

  const about = buildAbout();
  const contact = buildContact();
  const footer = el('footer', 'site-footer');
  footer.appendChild(el('p', '', t('home.footer.credits')));
  const hero = buildHero(trailsSection, about);
  main.append(trailsSection, about, contact);
  page.append(hero, main, footer);
  root.appendChild(page);
  let decor = null;

  let alive = true;
  let modal = null; // { node, opener, onKey }
  let featuredEl = null;

  // Scroll decoration (Lenis, ink branches, landing birds) is its own chunk, loaded after the first paint.
  const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 400));
  idle(() => import('./decor/index.js').then(({ createDecor }) => {
    if (!alive) return;
    decor = createDecor({
      page, hero, main,
      getSections: () => [
        { el: trailsSection, species: 'tucano', side: 'right' },
        ...(featuredEl ? [{ el: featuredEl, species: 'saira', side: 'left' }] : []),
        { el: about, species: 'sabia', side: 'right' },
        { el: contact, species: 'beija', side: 'left' },
      ],
    });
    smoothScroll = (el) => decor?.scrollTo(el) ?? false;
    decor.refresh();
    document.fonts?.ready.then(() => decor?.refresh());
  }), { timeout: 700 });

  function closePhoto() {
    if (!modal) return;
    const { node, opener, onKey } = modal;
    modal = null;
    document.removeEventListener('keydown', onKey, true);
    node.remove();
    document.body.classList.remove('modal-open');
    decor?.resume();
    if (opener && document.contains(opener)) opener.focus();
  }

  function openPhoto(item, opener) {
    closePhoto();
    const link = el('a', 'po-trail-link', t('home.featured.goToTrail'));
    link.href = `#/${item.trail.id}?station=${item.index + 1}`;
    link.addEventListener('click', (e) => { e.preventDefault(); closePhoto(); onSelect(item.trail.id, item.index + 1); });
    const extra = document.createDocumentFragment();
    extra.append(link, followLink('po-follow', t('home.follow.print')));
    const { node, loadFull } = buildPrintOverlay(item.bird, { onClose: closePhoto, extra });
    node.classList.add('po-home');
    const onKey = (e) => {
      if (e.code === 'Escape') { e.preventDefault(); closePhoto(); return; }
      if (e.code !== 'Tab') return;
      const items = [...node.querySelectorAll(FOCUSABLE)];
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    modal = { node, opener, onKey };
    document.body.classList.add('modal-open');
    decor?.pause();
    node.dataset.lenisPrevent = '';
    root.appendChild(node);
    node.querySelector('.g-close')?.focus();
    loadFull(() => modal?.node === node);
  }

  // Trail plates and featured photos need each trail's birds.json (species count and featured entries).
  Promise.all(trails.map(async (trail) => ({ trail, birds: await loadBirds(trail.dataUrl) }))).then(async (loaded) => {
    if (!alive) return;
    for (const { trail, birds } of loaded) plates.appendChild(buildPlate(trail, birds, onSelect));
    const items = [];
    for (const { trail, birds } of loaded) {
      const manifest = (await fetchJson(trail.dataUrl.replace(/[^/]*$/, '') + 'thumbs/featured.json')) ?? {};
      birds.forEach((bird, index) => {
        if (bird.featured && manifest[bird.id]) items.push({ trail, bird, index, size: manifest[bird.id] });
      });
    }
    if (!alive || !items.length) return;
    featuredEl = buildFeatured(items.slice(0, 6), openPhoto);
    main.insertBefore(featuredEl, about);
    decor?.refresh();
  });

  return () => {
    alive = false;
    decor?.dispose();
    decor = null;
    smoothScroll = null;
    closePhoto();
    document.body.classList.remove('is-home');
    page.remove();
  };
}
