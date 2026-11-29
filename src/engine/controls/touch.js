/** @returns {boolean} true on touch-primary devices (`?touch=1` forces it for debugging). */
export function isTouchPrimary() {
  try {
    if (new URLSearchParams(window.location.hash.split('?')[1] || '').get('touch') === '1') return true;
    return window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !window.matchMedia('(hover: hover)').matches);
  } catch { return false; }
}

const RADIUS = 52;      // joystick travel in px
const DEAD = 0.14;
const DRAG_START = 6;   // px before a touch counts as manual input

/**
 * Virtual joystick (left half of the screen) and look-drag (right half) on a transparent layer above the canvas.
 * HUD buttons sit above the layer, so taps on them never reach it.
 * @param {HTMLElement} root
 * @param {{setAxes:(f:number,r:number,run:boolean)=>void, look:(dx:number,dy:number)=>void}} controls
 * @returns {{setEnabled:(on:boolean)=>void, dispose:()=>void}}
 */
export function createTouchControls(root, controls) {
  const layer = document.createElement('div');
  layer.className = 'touch-layer';
  const base = document.createElement('div');
  base.className = 'joy-base';
  const knob = document.createElement('div');
  knob.className = 'joy-knob';
  base.appendChild(knob);
  layer.appendChild(base);
  root.appendChild(layer);

  let joyId = null, lookId = null, ox = 0, oz = 0, lx = 0, ly = 0, started = false, enabled = true;

  function moveBase(x, y) { base.style.left = x - 60 + 'px'; base.style.top = y - 60 + 'px'; base.style.bottom = 'auto'; }
  function resetJoy() {
    joyId = null; started = false;
    controls.setAxes(0, 0, false);
    knob.style.transform = 'translate(0, 0)';
    base.classList.remove('active');
    base.style.left = ''; base.style.top = ''; base.style.bottom = '';
  }

  function down(e) {
    if (!enabled || e.pointerType === 'mouse') return;
    e.preventDefault();
    layer.setPointerCapture?.(e.pointerId);
    if (e.clientX < window.innerWidth * 0.5) {
      if (joyId !== null) return;
      joyId = e.pointerId; ox = e.clientX; oz = e.clientY;
      moveBase(ox, oz);
      base.classList.add('active');
    } else if (lookId === null) {
      lookId = e.pointerId; lx = e.clientX; ly = e.clientY; started = false;
    }
  }
  function move(e) {
    if (e.pointerId === joyId) {
      let dx = e.clientX - ox, dy = e.clientY - oz;
      const l = Math.hypot(dx, dy);
      if (l > RADIUS) { dx *= RADIUS / l; dy *= RADIUS / l; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const m = Math.min(1, l / RADIUS);
      if (m < DEAD) controls.setAxes(0, 0, false);
      else controls.setAxes(-(dy / RADIUS), dx / RADIUS, m > 0.92);
    } else if (e.pointerId === lookId) {
      const dx = e.clientX - lx, dy = e.clientY - ly;
      if (!started && Math.hypot(dx, dy) < DRAG_START) return;
      started = true;
      lx = e.clientX; ly = e.clientY;
      controls.look(dx, dy);
    }
  }
  function up(e) {
    if (e.pointerId === joyId) resetJoy();
    if (e.pointerId === lookId) lookId = null;
  }
  layer.addEventListener('pointerdown', down);
  layer.addEventListener('pointermove', move);
  layer.addEventListener('pointerup', up);
  layer.addEventListener('pointercancel', up);

  return {
    setEnabled(on) { enabled = on; layer.hidden = !on; if (!on) { resetJoy(); lookId = null; } },
    dispose() { layer.remove(); },
  };
}
