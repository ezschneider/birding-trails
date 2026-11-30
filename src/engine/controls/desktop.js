const EYE_HEIGHT = 1.65;
const WALK_SPEED = 2.6;
const RUN_SPEED = 5.2;
const SENSITIVITY = 0.0022;

/**
 * Pointer-lock first-person controls (mouse look, WASD, Shift to run).
 * update() uses only scalars; no allocations per frame.
 * @param {import('three').PerspectiveCamera} camera
 * @param {HTMLElement} dom element that requests pointer lock
 * @param {{heightAt:(x:number,z:number)=>number, bounds:{minX:number,maxX:number,minZ:number,maxZ:number}}} terrain
 * @param {{x:number,z:number,radius:number}[]} [colliders] circular trunk colliders (pushed out of each frame)
 */
export function createDesktopControls(camera, dom, terrain, colliders = [], opts = {}) {
  const corridor = opts.corridor ?? null;
  camera.rotation.order = 'YXZ';
  let yaw = 0, pitch = 0, bobT = 0;
  let locked = false, paused = false;
  const keys = { w: false, a: false, s: false, d: false, shift: false };
  const listeners = { lock: [], unlock: [], input: [] };
  const axes = { f: 0, r: 0, run: false }; // external (touch) movement input
  const emitInput = () => { const a = listeners.input; for (let i = 0; i < a.length; i++) a[i](); };

  function applyRotation() { camera.rotation.set(pitch, yaw, 0); }

  function onMove(e) {
    if (!locked) return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) emitInput();
    yaw -= e.movementX * SENSITIVITY;
    pitch -= e.movementY * SENSITIVITY;
    pitch = Math.max(-1.45, Math.min(1.45, pitch));
    applyRotation();
  }
  function setKey(e, v) {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys.w = v; break;
      case 'KeyS': case 'ArrowDown': keys.s = v; break;
      case 'KeyA': case 'ArrowLeft': keys.a = v; break;
      case 'KeyD': case 'ArrowRight': keys.d = v; break;
      case 'ShiftLeft': case 'ShiftRight': keys.shift = v; break;
      default:
    }
  }
  const onKeyDown = (e) => { if (paused) return; setKey(e, true); if (e.code.startsWith("Key") && "WASD".includes(e.code[3]) || e.code.startsWith("Arrow")) emitInput(); };
  const onKeyUp = (e) => setKey(e, false);
  function onLockChange() {
    locked = document.pointerLockElement === dom;
    if (!locked) { keys.w = keys.a = keys.s = keys.d = keys.shift = false; }
    const arr = locked ? listeners.lock : listeners.unlock;
    for (let i = 0; i < arr.length; i++) arr[i]();
  }
  document.addEventListener('mousemove', onMove);
  document.addEventListener('pointerlockchange', onLockChange);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  return {
    get locked() { return locked; },
    /** Pauses movement while a dialog is open: held keys are released and new ones ignored. */
    setPaused(on) { paused = on; if (on) keys.w = keys.a = keys.s = keys.d = keys.shift = false; },
    /** Analog movement from touch: f forward, r right (-1..1), run. */
    setAxes(f, r, run) { axes.f = f; axes.r = r; axes.run = run; if (f !== 0 || r !== 0) emitInput(); },
    /** Rotates the view by pixel-like deltas (touch drag). */
    look(dx, dy) { yaw -= dx * SENSITIVITY * 1.4; pitch = Math.max(-1.45, Math.min(1.45, pitch - dy * SENSITIVITY * 1.4)); applyRotation(); emitInput(); },
    /** Requests pointer lock. */
    lock() { dom.requestPointerLock?.(); },
    /** @param {'lock'|'unlock'|'input'} ev (input: the visitor moved or looked by hand) @param {() => void} fn */
    on(ev, fn) { listeners[ev].push(fn); },
    /** Places the camera at a position looking at a target (plain {x,y,z} objects). */
    setPose(position, target) {
      camera.position.set(position.x, position.y, position.z);
      camera.lookAt(target.x, target.y, target.z);
      yaw = camera.rotation.y;
      pitch = camera.rotation.x;
      applyRotation();
    },
    /** Places the camera on the ground at (x, z). */
    placeAt(x, z) {
      camera.position.set(x, terrain.heightAt(x, z) + EYE_HEIGHT, z);
    },
    /** @param {number} dt seconds */
    update(dt) {
      const f = paused ? 0 : Math.max(-1, Math.min(1, (keys.w ? 1 : 0) - (keys.s ? 1 : 0) + axes.f));
      const r = paused ? 0 : Math.max(-1, Math.min(1, (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + axes.r));
      const p = camera.position;
      let moving = false;
      if (f !== 0 || r !== 0) {
        const len = Math.hypot(f, r);
        const speed = ((keys.shift || axes.run) ? RUN_SPEED : WALK_SPEED) * dt / Math.max(1, len);
        const sy = Math.sin(yaw), cy = Math.cos(yaw);
        // forward = (-sin yaw, -cos yaw); right = (cos yaw, -sin yaw)
        p.x += (-sy * f + cy * r) * speed;
        p.z += (-cy * f - sy * r) * speed;
        moving = true;
      }
      if (moving) {
        for (let i = 0; i < colliders.length; i++) {
          const c = colliders[i], dx = p.x - c.x, dz = p.z - c.z, rr = c.radius + 0.3;
          if (dx > rr || dx < -rr || dz > rr || dz < -rr) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 1e-4;
            p.x = c.x + (dx / d) * rr; p.z = c.z + (dz / d) * rr;
          }
        }
      }
      if (corridor && moving) corridor.push(p, dt);
      const b = terrain.bounds;
      if (p.x < b.minX) p.x = b.minX; else if (p.x > b.maxX) p.x = b.maxX;
      if (p.z < b.minZ) p.z = b.minZ; else if (p.z > b.maxZ) p.z = b.maxZ;
      if (moving) bobT += dt * ((keys.shift || axes.run) ? 11 : 7.5);
      const bob = moving ? Math.sin(bobT) * 0.035 : 0;
      p.y = terrain.heightAt(p.x, p.z) + EYE_HEIGHT + bob;
    },
    dispose() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('pointerlockchange', onLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      if (document.pointerLockElement === dom) document.exitPointerLock();
      listeners.lock.length = listeners.unlock.length = 0;
    },
  };
}
