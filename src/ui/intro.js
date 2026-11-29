import { t } from '../i18n/index.js';

/**
 * Trail intro overlay: title, instructions and the enter button.
 * Reappears whenever pointer lock is released.
 * @param {HTMLElement} root
 * @param {{title: string, onEnter: () => void, onBack: () => void}} opts
 * @returns {{visible: boolean, show: () => void, hide: () => void, dispose: () => void}}
 */
export function createIntro(root, { title, onEnter, onBack, onMenu, touch = false }) {
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = '<h1></h1><p class="instr"></p><button class="btn" type="button"></button>';
  el.querySelector('h1').textContent = title;
  el.querySelector('.instr').textContent = t(touch ? 'trail.instructionsTouch' : 'trail.instructions');
  const btn = el.querySelector('.btn');
  btn.textContent = t('trail.enter');
  btn.addEventListener('click', onEnter);

  const menuBtn = document.createElement('button');
  menuBtn.className = 'link menu-link';
  menuBtn.type = 'button';
  menuBtn.textContent = t('menu.title');
  menuBtn.addEventListener('click', () => onMenu?.());

  const back = document.createElement('button');
  back.className = 'link';
  back.type = 'button';
  back.textContent = '← ' + t('trail.backHome');
  back.addEventListener('click', onBack);

  root.append(el, back, menuBtn);
  return {
    get visible() { return !el.classList.contains('hidden'); },
    show() { el.classList.remove('hidden'); back.hidden = false; menuBtn.hidden = false; btn.textContent = t('trail.resume'); },
    hide() { el.classList.add('hidden'); back.hidden = true; menuBtn.hidden = true; },
    dispose() { el.remove(); back.remove(); menuBtn.remove(); },
  };
}
