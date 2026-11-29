import { t } from '../i18n/index.js';
import { trails } from '../trails/index.js';

const base = import.meta.env.BASE_URL;

/** @param {string} path path relative to public/ */
export function assetUrl(path) {
  return base + path;
}

/**
 * Fetches the number of birds in a trail's data file.
 * @param {string} dataUrl
 * @returns {Promise<number>}
 */
async function countBirds(dataUrl) {
  try {
    const res = await fetch(assetUrl(dataUrl));
    const data = await res.json();
    return Array.isArray(data) ? data.length : 0;
  } catch {
    return 0;
  }
}

/**
 * Renders the trail picker into root.
 * @param {HTMLElement} root
 * @param {(id: string) => void} onSelect
 * @returns {() => void} dispose
 */
export function showHome(root, onSelect) {
  const el = document.createElement('div');
  el.className = 'home';
  el.innerHTML = '<header><h1></h1><p></p></header><div class="cards"></div>';
  el.querySelector('h1').textContent = t('site.title');
  el.querySelector('p').textContent = t('site.intro');
  const cards = el.querySelector('.cards');
  for (const trail of trails) {
    const card = document.createElement('button');
    card.className = 'trail-card';
    card.type = 'button';
    card.innerHTML = '<img alt=""><div class="meta"><h2></h2><span></span></div>';
    const img = card.querySelector('img');
    img.src = assetUrl(trail.cover);
    img.alt = t(trail.titleKey);
    card.querySelector('h2').textContent = t(trail.titleKey);
    const count = card.querySelector('span');
    countBirds(trail.dataUrl).then((n) => {
      count.textContent = n === 1 ? t('home.birdCountOne') : t('home.birdCount', { count: n });
    });
    card.addEventListener('click', () => onSelect(trail.id));
    cards.appendChild(card);
  }
  root.appendChild(el);
  return () => el.remove();
}
