import { t } from '../i18n/index.js';
import { trails } from '../trails/index.js';
import { loadBirds } from '../engine/gallery/birds.js';
import { loadSeen } from '../engine/gallery/progress.js';

const base = import.meta.env.BASE_URL;

/** @param {string} path path relative to public/ */
export function assetUrl(path) {
  return base + path;
}

/**
 * Renders the trail picker into root, with the bird checklist progress of every trail and in total.
 * @param {HTMLElement} root
 * @param {(id: string) => void} onSelect
 * @returns {() => void} dispose
 */
export function showHome(root, onSelect) {
  const el = document.createElement('div');
  el.className = 'home';
  el.innerHTML = '<header><h1></h1><p class="intro"></p><p class="total" role="status"></p></header><div class="cards"></div>';
  el.querySelector('h1').textContent = t('site.title');
  el.querySelector('.intro').textContent = t('site.intro');
  const totalEl = el.querySelector('.total');
  const cards = el.querySelector('.cards');
  const tally = new Array(trails.length).fill(null);
  const showTotal = () => {
    const done = tally.filter(Boolean);
    const total = done.reduce((a, r) => a + r.total, 0);
    if (!total || done.length < trails.length) return;
    totalEl.textContent = t('home.totalProgress', { seen: done.reduce((a, r) => a + r.seen, 0), total });
  };
  trails.forEach((trail, i) => {
    const card = document.createElement('button');
    card.className = 'trail-card';
    card.type = 'button';
    card.innerHTML = '<img alt=""><div class="meta"><h2></h2><span class="count"></span></div>';
    const img = card.querySelector('img');
    img.src = assetUrl(trail.cover);
    img.alt = '';
    const title = t(trail.titleKey);
    card.querySelector('h2').textContent = title;
    const count = card.querySelector('.count');
    loadBirds(trail.dataUrl).then((birds) => {
      const seenIds = loadSeen(trail.id);
      const seen = birds.filter((b) => seenIds.has(b.id)).length;
      tally[i] = { seen, total: birds.length };
      count.textContent = birds.length === 1 ? t('home.progressOne', { seen }) : t('home.progress', { seen, total: birds.length });
      card.setAttribute('aria-label', `${title}: ${count.textContent}`);
      showTotal();
    });
    card.addEventListener('click', () => onSelect(trail.id));
    cards.appendChild(card);
  });
  root.appendChild(el);
  return () => el.remove();
}
