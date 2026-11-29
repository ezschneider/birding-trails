import { createTrailSamples } from './trail-samples.js';

const EYE = 1.65;
const WALK = 2.1;          // m/s
const BLEND = 6.5;         // metres around a stop over which the camera drifts to the station
const AUTO_CONTINUE = 20;  // seconds a stop waits before the tour moves on by itself
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Guided tour: the camera walks the trail at walking pace with a smoothed look-ahead, eases to a stop in front of
 * each station (in trail order), dwells, then carries on to the end. Manual input pauses it (`pause()`).
 * States: 'off' | 'walking' | 'dwell' | 'paused' | 'done'. Per-frame update is allocation-free.
 * @param {{
 *  trail: {sampleTrail: Function, length: number},
 *  stations: import('../gallery/placement.js').Station[],
 *  groundAt: (x:number, z:number) => number,
 *  controls: {setPose: Function},
 *  camera: {position: {x:number,y:number,z:number}},
 *  speed?: number
 * }} o speed: time acceleration (debug `?tourSpeed=N`)
 */
export function createTour({ trail, stations, groundAt, controls, camera, speed = 1 }) {
  const L = trail.length;
  const samples = createTrailSamples(trail);
  const stops = stations
    .map((st) => ({ st, s: samples.nearest(st.view.x, st.view.z).u * L, done: false }))
    .sort((a, b) => a.s - b.s);
  const listeners = { stop: [], end: [], state: [] };
  const emit = (ev, a) => { const l = listeners[ev]; for (let i = 0; i < l.length; i++) l[i](a); };

  let state = 'off';
  let s = 0, since = 99, dwell = 0, current = null, bob = 0;
  const pos = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
  const lt = { x: 0, y: 0, z: 0, init: false }; // smoothed look target
  const log = (window.__tourLog = []);

  function setState(next) { if (state !== next) { state = next; emit('state', state); } }

  /** Trail point at arc length a (clamped) into out. */
  function at(a, out) {
    const p = trail.sampleTrail(Math.min(1, Math.max(0, a / L))).position;
    out.x = p.x; out.z = p.z;
  }

  function nextStop() {
    for (let i = 0; i < stops.length; i++) if (!stops[i].done && stops[i].s >= s - 0.3) return stops[i];
    return null;
  }

  function placeCamera(dt) {
    at(s, pos);
    at(s + 5, look);
    look.y = groundAt(look.x, look.z) + EYE - 0.1;
    // Drift toward the closest unfinished-or-current stop's viewing position.
    let w = 0, st = null;
    for (let i = 0; i < stops.length; i++) {
      const d = Math.abs(s - stops[i].s);
      const k = 1 - smooth(0, BLEND, d);
      if (k > w) { w = k; st = stops[i].st; }
    }
    if (st) {
      pos.x += (st.view.x - pos.x) * w; pos.z += (st.view.z - pos.z) * w;
      look.x += (st.x - look.x) * w; look.z += (st.z - look.z) * w;
      look.y += (st.centerY - look.y) * w;
    }
    if (!lt.init) { lt.x = look.x; lt.y = look.y; lt.z = look.z; lt.init = true; }
    const k = Math.min(1, dt * 3.2);
    lt.x += (look.x - lt.x) * k; lt.y += (look.y - lt.y) * k; lt.z += (look.z - lt.z) * k;
    pos.y = groundAt(pos.x, pos.z) + EYE + (state === 'walking' ? Math.sin(bob) * 0.025 : 0);
    controls.setPose(pos, lt);
  }

  return {
    get state() { return state; },
    get active() { return state === 'walking' || state === 'dwell'; },
    stops,
    /** @param {'stop'|'end'|'state'} ev stop: (station); end: (); state: (state) */
    on(ev, fn) { listeners[ev].push(fn); },
    /** Starts (or resumes) from the trail point nearest to the camera. */
    start() {
      const r = samples.nearest(camera.position.x, camera.position.z);
      s = r.u * L; since = 99; lt.init = false;
      if (state === 'off' || state === 'done') { for (const p of stops) p.done = p.s < s - 0.3; }
      log.length = 0;
      setState('walking');
    },
    /** Resumes after a manual pause or a stop. */
    resume() {
      if (state === 'dwell') { since = 0; current = null; setState('walking'); return; }
      if (state === 'paused') this.start();
    },
    /** Manual input pauses the tour (no-op unless it is walking). */
    pause() { if (state === 'walking') setState('paused'); },
    stop() { setState('off'); },
    /** @param {number} dt seconds (real time; acceleration applied here) */
    update(dt) {
      if (state !== 'walking' && state !== 'dwell') return;
      const sdt = dt * speed;
      if (state === 'dwell') {
        dwell += sdt;
        placeCamera(dt * speed);
        if (dwell > AUTO_CONTINUE) emit('stop', null); // null: time to move on
        return;
      }
      const nx = nextStop();
      let v = WALK;
      if (nx) v *= Math.max(0.12, Math.min(1, (nx.s - s) / 5));
      v *= Math.min(1, 0.25 + since / 3);
      const step = nx ? Math.min(v * sdt, Math.max(0, nx.s - s)) : v * sdt; // never walk past a stop
      s += step; since += step;
      bob += step * 3.4;
      if (nx && nx.s - s < 0.08) {
        s = nx.s; nx.done = true; current = nx; dwell = 0;
        log.push(nx.st.index);
        setState('dwell');
        placeCamera(sdt);
        emit('stop', nx.st);
        return;
      }
      if (s >= L - 0.5) { s = L - 0.5; placeCamera(sdt); log.push('end'); setState('done'); emit('end'); return; }
      placeCamera(sdt);
    },
  };
}
