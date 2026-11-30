import * as THREE from 'three';
import { topoFovFor, topoFarFor, applyTopoStyle, setTopoLineScale } from './framing.js';
import { topoUniforms } from '../shaders/topo.js';

const DEFAULTS = { duration: 1.8, endFov: 70, approach: 30, pitchDeg: 35, bobAmp: 0.035, clearance: 1.4 };
const NEAR_CLEAR = 4; // m of vegetation-free space around the flying camera
const HALF_PI = Math.PI / 2;

const smooth = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Generic "enter the map" camera flight. Progress 0 is the overhead topo view exactly matching `topo.webp` (same
 * framing, uTopoMix 1); progress 1 is first person at the trailhead (uTopoMix 0). The camera is an orbit around a moving
 * focus point T: T glides from the map centre to the point the first-person camera looks at, the distance falls
 * exponentially (fast first, gentle landing), the pitch goes 90 -> ~35 degrees by the half-way point (so trunks are never
 * seen end-on) and then eases to the final eye-level pitch, while the heading turns from north to the trail direction
 * early on (the camera ends up flying down the trail corridor, clear of trunks). Vegetation grows in layer by layer
 * (see `createTopoScene`), driven by the topo mix. Nothing is allocated after construction: `set(p)` is render-loop safe.
 *
 * @param {ReturnType<import('../world.js').createWorld>} world
 * @param {object} o
 * @param {import('./framing.js').TopoFraming} o.framing overhead framing of the map image
 * @param {{position: {x:number,y:number,z:number}, target: {x:number,y:number,z:number}}} [o.trailhead] end pose
 *   (default `world.trailhead()`)
 * @param {number} [o.duration=1.8] seconds
 * @param {number} [o.approach=30] camera distance (m) to the focus at the half-way point
 * @param {number} [o.pitchDeg=35] camera pitch at the half-way point
 * @param {boolean} [o.reduced=false] crossfade only (prefers-reduced-motion / low quality): no flight, the scene is
 *   already at the trailhead and only `stage` fades
 * @param {{setCover: (opacity: number) => void, setOverlay?: (opacity: number) => void}} [o.stage] DOM cover (the map image
 *   and its trail overlay), faded out as the dive starts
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
  const colliders = world.colliders ?? [];
  const groundAt = world.terrain.groundAt ?? world.terrain.heightAt;
  const phiMid = THREE.MathUtils.degToRad(cfg.pitchDeg);
  const bobFreq = 7.5;
  const near = topoUniforms.uTopoNear.value;

  const T = new THREE.Vector3();                           // moving focus point
  const TA = new THREE.Vector3(f.x, f.groundY, f.z);       // overhead focus: map centre
  const TC = new THREE.Vector3();                          // end focus (what the first-person camera looks at)
  const C = new THREE.Vector3();                           // end camera position
  const tmp = new THREE.Vector3();
  const endHandoff = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };
  const dA = f.y - f.groundY;                              // overhead distance
  let dEnd = 8, phiEnd = 0, dYaw = 0;
  let fov0 = 30;
  let progress = 0;
  let state = 'topo';
  let raf = 0;

  /** Sets the end pose as an orbit: distance, pitch and heading from the focus to the camera. */
  function setEnd(position, target) {
    C.set(position.x, position.y, position.z);
    TC.set(target.x, target.y, target.z);
    tmp.subVectors(C, TC);
    dEnd = Math.max(0.5, tmp.length());
    phiEnd = Math.asin(THREE.MathUtils.clamp(tmp.y / dEnd, -1, 1));
    // View heading h = (sin yaw, cos yaw); north (-z) is yaw = PI. The turn takes the shortest way.
    const yawEnd = Math.hypot(tmp.x, tmp.z) < 1e-4 ? Math.PI : Math.atan2(-tmp.x, -tmp.z);
    dYaw = Math.atan2(Math.sin(yawEnd - Math.PI), Math.cos(yawEnd - Math.PI));
  }
  camera.far = Math.max(gameFar, topoFarFor(f));
  camera.updateProjectionMatrix();
  applyTopoStyle(f);
  const th = o.trailhead ?? world.trailhead();
  setEnd(th.position, th.target);

  /** Applies progress p (0 overhead topo .. 1 first person) to the camera, the topo mix and the cover. */
  function set(p) {
    progress = p < 0 ? 0 : p > 1 ? 1 : p;
    // Mix 1 -> 0.6: watercolour map, camera nearly still; 0.6 -> 0.3: tilt, descent, trees grow; 0.3 -> 0: understory, litter, fog.
    const s = Math.pow(smooth(0, 1, progress), 2);
    world.setTopoMix(1 - smooth(0, 1, progress));
    setTopoLineScale(topoUniforms.uTopoLine, f, world.canvas.width, world.canvas.height);
    if (cfg.reduced) { // crossfade: the scene already stands at the end pose
      camera.position.copy(C);
      camera.up.set(0, 1, 0);
      camera.lookAt(TC);
      camera.fov = endFov;
      camera.updateProjectionMatrix();
      near.w = 0;
      world.setTopoMix(0);
      o.stage?.setCover(1 - progress);
      o.stage?.setOverlay?.(1 - progress);
      return;
    }
    o.stage?.setCover(1 - smooth(0, 0.06, progress)); // the canvas below is identical: the image just steps aside
    o.stage?.setOverlay?.(1 - smooth(0.1, 0.3, progress)); // trail and dots stay until the canvas draws its own, then leave with the paper

    // Pitch: 90 -> phiMid (by half-way) -> final pitch.
    const phi = s < 0.5
      ? phiMid + (HALF_PI - phiMid) * (1 - smooth(0, 0.5, s))
      : phiEnd + (phiMid - phiEnd) * (1 - smooth(0.5, 1, s));
    // Distance: geometric from the overhead height to the half-way distance to the end distance.
    const dMid = Math.min(cfg.approach, Math.sqrt(dA * dEnd));
    const d = s < 0.5 ? dA * Math.pow(dMid / dA, Math.pow(s * 2, 1.5)) : dMid * Math.pow(dEnd / dMid, (s - 0.5) * 2);
    const e = smooth(0, 0.8, s);
    T.set(TA.x + (TC.x - TA.x) * e, TA.y + (TC.y - TA.y) * e, TA.z + (TC.z - TA.z) * e);
    const yaw = Math.PI + dYaw * smooth(0.18, 0.6, s); // stays north-up while the map is on screen
    const sy = Math.sin(yaw), cy = Math.cos(yaw), cp = Math.cos(phi), sp = Math.sin(phi);
    let py = T.y + d * sp;
    const px = T.x - d * cp * sy, pz = T.z - d * cp * cy;
    let px2 = px, pz2 = pz;
    if (s > 0.3 && s < 0.98) { // keep trunks out of the lens: steer around colliders
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i], dx = px2 - c.x, dz = pz2 - c.z, rr = c.radius + 1.2;
        if (dx > rr || dx < -rr || dz > rr || dz < -rr) continue;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) { const l = Math.sqrt(d2) || 1e-4; px2 = c.x + (dx / l) * rr; pz2 = c.z + (dz / l) * rr; }
      }
    }
    if (s > 0.02) { const g = groundAt(px2, pz2) + cfg.clearance; if (py < g) py = g; }
    // Walking sway: fades in for the last stretch and is zero again at the handoff.
    py += smooth(0.55, 0.85, progress) * (1 - smooth(0.9, 1, progress)) * cfg.bobAmp * Math.sin(progress * cfg.duration * bobFreq);
    camera.position.set(px2, py, pz2);
    // Clearance: dissolve any vegetation within NEAR_CLEAR m of the lens (all plants, not only trunk colliders).
    near.set(px2, py, pz2, s > 0.02 ? NEAR_CLEAR * (1 - smooth(0.9, 1, progress)) : 0);
    // Screen-up: the heading (north) while looking straight down, world up once the view is oblique.
    const w = smooth(1.2, HALF_PI, phi);
    camera.up.set(sy * w, 1 - w, cy * w);
    camera.lookAt(T);
    camera.fov = fov0 + (endFov - fov0) * s;
    camera.updateProjectionMatrix();
    if (progress >= 1) camera.up.set(0, 1, 0);
  }

  function refreshFov0() { fov0 = topoFovFor(f, camera.aspect); }

  function run(from, to, onEnd) {
    cancelAnimationFrame(raf);
    return new Promise((resolve) => {
      const dur = cfg.reduced ? 0.55 : cfg.duration;
      const t0 = performance.now();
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

  return {
    get progress() { return progress; },
    get state() { return state; },
    set(p) { refreshFov0(); set(p); },
    enter() {
      world.hold(true);
      state = 'flying';
      setEnd(th.position, th.target);
      return run(0, 1, () => {
        // Hand the final pose to the first-person controls (they derive yaw / pitch from it).
        endHandoff.position.x = C.x; endHandoff.position.y = C.y; endHandoff.position.z = C.z;
        endHandoff.target.x = TC.x; endHandoff.target.y = TC.y; endHandoff.target.z = TC.z;
        world.setTopoMix(0);
        near.w = 0;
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
      camera.getWorldDirection(tmp);
      TC.copy(camera.position).addScaledVector(tmp, 10);
      endHandoff.position.x = camera.position.x; endHandoff.position.y = camera.position.y; endHandoff.position.z = camera.position.z;
      endHandoff.target.x = TC.x; endHandoff.target.y = TC.y; endHandoff.target.z = TC.z;
      setEnd(endHandoff.position, endHandoff.target);
      return run(1, 0, () => { world.setTopoMix(1); near.w = 0; state = 'topo'; });
    },
    dispose() { cancelAnimationFrame(raf); },
  };
}
