import { t } from '../i18n/index.js';

const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/**
 * Soft "how to walk" hint shown after arriving at the trailhead (no click gate). Fades out as soon as the visitor presses a
 * movement key (W A S D / arrows) or moves the joystick / drags to look on touch.
 * @param {HTMLElement} root
 * @param {{touch: boolean, tourOn: boolean, controls: {on: (ev: 'input', fn: () => void) => void}}} o
 * @returns {{setTourRunning: (on: boolean) => void, dismiss: () => void, suppress: (on: boolean) => void, dispose: () => void}}
 */
export function createWalkHint(root, { touch, tourOn, controls }) {
  const el = document.createElement('div');
  el.className = 'g-walkhint';
  el.setAttribute('role', 'status');
  const main = document.createElement('p');
  main.className = 'gw-main';
  const setText = (on) => { main.textContent = t(on ? (touch ? 'hint.tourTouch' : 'hint.tourDesktop') : (touch ? 'hint.walkTouch' : 'hint.walkDesktop')); };
  setText(tourOn);
  el.appendChild(main);
  if (!touch) {
    const keys = document.createElement('p');
    keys.className = 'gw-keys';
    keys.textContent = t('hint.keys');
    el.appendChild(keys);
  }
  root.appendChild(el);

  let gone = false, suppressed = false, timer = 0;
  function dismiss() {
    if (gone) return;
    gone = true;
    el.classList.add('out');
    window.removeEventListener('keydown', onKey, true);
    timer = setTimeout(() => el.remove(), 800);
  }
  function onKey(e) { if (!suppressed && MOVE_CODES.has(e.code)) dismiss(); }
  window.addEventListener('keydown', onKey, true);
  controls.on('input', () => { if (!suppressed) dismiss(); });

  return {
    dismiss,
    /** Keeps the wording in step with the real tour state. */
    setTourRunning(on) { if (!gone) setText(on); },
    /** Hides the hint while a dialog is open (it comes back afterwards unless already dismissed). */
    suppress(on) { suppressed = on; if (!gone) el.classList.toggle('quiet', on); },
    dispose() { gone = true; clearTimeout(timer); window.removeEventListener('keydown', onKey, true); el.remove(); },
  };
}
