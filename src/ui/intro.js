import { t } from '../i18n/index.js';

/**
 * Trail intro overlay: title, instructions and the enter button.
 * Reappears whenever pointer lock is released.
 * @param {HTMLElement} root
 * @param {{title: string, onEnter: () => void, onBack: () => void}} opts
 * @returns {{visible: boolean, show: () => void, hide: () => void, dispose: () => void}}
 */
export function createIntro(root, { title, onEnter, onBack }) {
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = '<h1></h1><p class="instr"></p><button class="btn" type="button"></button>';
  el.querySelector('h1').textContent = title;
  el.querySelector('.instr').textContent = t('trail.instructions');
  const btn = el.querySelector('.btn');
  btn.textContent = t('trail.enter');
  btn.addEventListener('click', onEnter);

  const back = document.createElement('button');
  back.className = 'link';
  back.type = 'button';
  back.textContent = '← ' + t('trail.backHome');
  back.addEventListener('click', onBack);

  root.append(el, back);
  return {
    get visible() { return !el.classList.contains('hidden'); },
    show() { el.classList.remove('hidden'); back.hidden = false; btn.textContent = t('trail.resume'); },
    hide() { el.classList.add('hidden'); back.hidden = true; },
    dispose() { el.remove(); back.remove(); },
  };
}
