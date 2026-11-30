import * as THREE from 'three';
import { topoFovFor, topoFarFor, applyTopoStyle, setTopoLineScale } from './framing.js';
import { topoUniforms } from '../shaders/topo.js';

const DEFAULTS = { duration: 1.8, endFov: 70, approach: 28, pitchDeg: 35, bobAmp: 0.035 };

const smooth = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Generic "enter the map" camera flight. Progress 0 is the overhead topo view exactly matching `topo.webp` (same
 * framing, uTopoMix 1); progress 1 is first person at the trailhead (uTopoMix 0, ambience and shafts on). In between,
 * one continuous move: the camera pitches from top-down to ~35 degrees while it descends toward the trailhead, the
 * paper turns into the real terrain, vegetation grows in and the FOV opens to the gameplay value. Nothing is
 * allocated after construction, so `set(p)` is safe in a render loop.
 *
 * Everything is derived from data: the framing (topo-path.json), the trail start (`world.trailhead()`) and an optional
 * intermediate viewpoint.
 *
 * @param {ReturnType<import('../world.js').createWorld>} world
 * @param {object} o
 * @param {import('./framing.js').TopoFraming} o.framing overhead framing of the map image
 * @param {{position: {x:number,y:number,z:number}, target: {x:number,y:number,z:number}}} [o.trailhead] end pose
 *   (default `world.trailhead()`)
 * @param {{position: {x:number,y:number,z:number}, target: {x:number,y:number,z:number}}} [o.viewpoint] mid-flight pose at
 *   ~35 degrees pitch (default: `approach` metres behind the trailhead, looking along the trail)
 * @param {number} [o.duration=1.8] seconds
 * @param {boolean} [o.reduced=false] crossfade only (prefers-reduced-motion / low quality): no flight, the scene is
 *   already at the trailhead and only `stage` fades
 * @param {{setCover: (opacity: number) => void}} [o.stage] DOM cover (the map image); opacity 1 -> 0 as the dive starts
 * @param {number} [o.endFov] FOV at the trailhead (default: the camera's FOV at construction, 70)
 * @returns {{
 *   progress: number,
 *   state: 'topo'|'flying'|'walk',
 *   set: (p: number) => void,
 *   enter: () => Promise<void>,
 *   leave: () => Promise<void>,
 *   dispose: () => void
 * }} `set(p)`: freeze at a progress (debug / scrubbing); `enter()`: play 0 -> 1 then give control to first person;
 *   `leave()`: reverse from the current pose back to the overhead view (control is held at the end).
 */
export function createMapDive(world, o) {
  const cfg = { ...DEFAULTS, ...o };
  const { camera, controls } = world;
  const f = o.framing;
  const endFov = o.endFov ?? camera.fov;
  const gameFar = camera.far; // the overhead view needs a longer far plane; gameplay gets its own back at the end
  const bobFreq = 7.5;

  const A = new THREE.Vector3(f.x, f.y, f.z);              // overhead camera
  const TA = new THREE.Vector3(f.x, f.groundY, f.z);       // overhead look-at
  const B = new THREE.Vector3(), TB = new THREE.Vector3(); // mid-flight pose (on the path)
  const C = new THREE.Vector3(), TC = new THREE.Vector3(); // end pose (first person)
  const Bc = new THREE.Vector3(), TBc = new THREE.Vector3(); // quadratic control points through B / TB at s = 0.5
  const pos = new THREE.Vector3(), tgt = new THREE.Vector3(), up = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const endHandoff = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };
  const fov0 = { v: 0 };
  const groundAt = world.terrain.groundAt ?? world.terrain.heightAt;
  let h0 = 800, h1 = 1.65, lambda = 4; // altitude decay: y(s) passes through the mid-flight pose height at s = 0.5
  let progress = 0;
  let state = 'topo';
  let raf = 0;
  let t0 = 0;

  /** Sets the end pose (and derives the mid-flight pose from it unless a custom viewpoint was given). */
  function setEnd(position, target, custom) {
    C.set(position.x, position.y, position.z);
    TC.set(target.x, target.y, target.z);
    if (custom) {
      B.set(custom.position.x, custom.position.y, custom.position.z);
      TB.set(custom.target.x, custom.target.y, custom.target.z);
    } else {
      // Behind the end pose along its (horizontal) view direction, high enough for the chosen pitch.
      dir.subVectors(TC, C); dir.y = 0;
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
      dir.normalize();
      const pitch = THREE.MathUtils.degToRad(cfg.pitchDeg);
      TB.set(C.x + dir.x * cfg.approach * 0.5, C.y - 1.6, C.z + dir.z * cfg.approach * 0.5);
      B.set(TB.x - dir.x * cfg.approach, TB.y + Math.tan(pitch) * cfg.approach, TB.z - dir.z * cfg.approach);
    }
    // Quadratic Bezier A -> Bc -> C that passes through B at s = 0.5.
    Bc.copy(B).multiplyScalar(2).addScaledVector(A, -0.5).addScaledVector(C, -0.5);
    // Height above the ground under the camera: from the overhead height down to eye level, through B's height at s = 0.5.
    h0 = A.y - groundAt(A.x, A.z);
    h1 = C.y - groundAt(C.x, C.z);
    const r = Math.min(0.45, Math.max(0.002, (B.y - groundAt(B.x, B.z) - h1) / Math.max(1, h0 - h1)));
    lambda = -2 * Math.log(r / (1 - r));
    TBc.copy(TB).multiplyScalar(2).addScaledVector(TA, -0.5).addScaledVector(TC, -0.5);
  }
  camera.far = Math.max(gameFar, topoFarFor(f));
  camera.updateProjectionMatrix();
  applyTopoStyle(f);
  const th = o.trailhead ?? world.trailhead();
  setEnd(th.position, th.target, o.viewpoint);

  const bez = (out, p0, p1, p2, s) => {
    const a = (1 - s) * (1 - s), b = 2 * s * (1 - s), c = s * s;
    return out.set(p0.x * a + p1.x * b + p2.x * c, p0.y * a + p1.y * b + p2.y * c, p0.z * a + p1.z * b + p2.z * c);
  };

  /** Applies progress p (0 overhead topo .. 1 first person) to the camera, the topo mix and the cover. */
  function set(p) {
    progress = p < 0 ? 0 : p > 1 ? 1 : p;
    const s = easeInOut(progress);
    const mix = 1 - smooth(0.06, 0.86, progress);
    world.setTopoMix(mix);
    setTopoLineScale(topoUniforms.uTopoLine, f, world.canvas.width, world.canvas.height);
    o.stage?.setCover(1 - smooth(0, 0.1, progress));
    if (cfg.reduced) { // crossfade: the scene already stands at the end pose
      camera.position.copy(C);
      camera.up.set(0, 1, 0);
      camera.lookAt(TC);
      camera.fov = endFov;
      camera.updateProjectionMatrix();
      world.setTopoMix(0);
      o.stage?.setCover(1 - smooth(0, 1, progress));
      return;
    }
    bez(pos, A, Bc, C, s);
    // Altitude falls exponentially (fast first, gentle landing); x / z follow the Bezier.
    const eL = Math.exp(-lambda);
    pos.y = groundAt(pos.x, pos.z) + h1 + (h0 - h1) * (Math.exp(-lambda * s) - eL) / (1 - eL);
    bez(tgt, TA, TBc, TC, s);
    // Bob: a tiny walking sway fades in for the last stretch and is zero again at the handoff.
    const env = smooth(0.55, 0.85, progress) * (1 - smooth(0.9, 1, progress));
    pos.y += env * cfg.bobAmp * Math.sin(progress * cfg.duration * bobFreq);
    const k = smooth(0, 0.85, s);                     // screen-up: north (-z) while overhead, world up at the end
    up.set(0, k, -(1 - k));
    camera.position.copy(pos);
    camera.up.copy(up);
    camera.lookAt(tgt);
    camera.fov = fov0.v + (endFov - fov0.v) * s;
    camera.updateProjectionMatrix();
    if (progress >= 1) camera.up.set(0, 1, 0);
  }

  function refreshFov0() { fov0.v = topoFovFor(f, camera.aspect); }

  function run(from, to, onEnd) {
    cancelAnimationFrame(raf);
    return new Promise((resolve) => {
      const dur = cfg.reduced ? 0.55 : cfg.duration;
      t0 = performance.now();
      const step = (now) => {
        const x = Math.min(1, (now - t0) / (dur * 1000));
        refreshFov0();
        set(from + (to - from) * x);
        if (x < 1) raf = requestAnimationFrame(step);
        else { onEnd(); resolve(); }
      };
      raf = requestAnimationFrame(step);
    });
  }

  const api = {
    get progress() { return progress; },
    get state() { return state; },
    set(p) { refreshFov0(); set(p); },
    enter() {
      world.hold(true);
      state = 'flying';
      setEnd(th.position, th.target, o.viewpoint);
      return run(0, 1, () => {
        // Hand the final pose to the first-person controls (they derive yaw / pitch from it).
        endHandoff.position.x = C.x; endHandoff.position.y = C.y; endHandoff.position.z = C.z;
        endHandoff.target.x = TC.x; endHandoff.target.y = TC.y; endHandoff.target.z = TC.z;
        world.setTopoMix(0);
        camera.far = gameFar;
        camera.updateProjectionMatrix();
        controls.setPose(endHandoff.position, endHandoff.target);
        world.hold(false);
        state = 'walk';
      });
    },
    leave() {
      world.hold(true);
      state = 'flying';
      camera.far = Math.max(gameFar, topoFarFor(f));
      // Start from wherever the visitor stands: look 10 m ahead along the current view.
      camera.getWorldDirection(dir);
      tgt.copy(camera.position).addScaledVector(dir, 10);
      endHandoff.position.x = camera.position.x; endHandoff.position.y = camera.position.y; endHandoff.position.z = camera.position.z;
      endHandoff.target.x = tgt.x; endHandoff.target.y = tgt.y; endHandoff.target.z = tgt.z;
      setEnd(endHandoff.position, endHandoff.target, null);
      return run(1, 0, () => { world.setTopoMix(1); state = 'topo'; });
    },
    dispose() { cancelAnimationFrame(raf); },
  };
  return api;
}
