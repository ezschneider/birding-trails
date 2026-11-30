import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';

/**
 * Idle behaviour for fauna-kit animals. Mostly stillness with small, randomly timed, natural movements.
 * Deterministic per `preset.seed` (own clock, driven by `dt`), frame-rate independent (events are timed in seconds,
 * motion uses fixed-step damped springs) and allocation-free per frame.
 */

const _cam = new THREE.Vector3();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = (t) => t * t * (3 - 2 * t);

/** Damped spring state. */
function spring(x = 0) { return { x, v: 0 }; }

/** Advances a spring towards `target` (angular frequency w, damping ratio z) with fixed sub-steps. */
function stepSpring(s, target, w, z, dt) {
  const n = Math.min(10, Math.ceil(dt * 120)), h = dt / n;
  for (let i = 0; i < n; i++) {
    s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * h;
    s.x += s.v * h;
  }
}

/** Random value in [range[0], range[1]) */
function between(rng, r) { return r[0] + rng() * (r[1] - r[0]); }

/**
 * @typedef {object} BirdIdlePreset
 * @property {number} [seed=1]
 * @property {number} [activity=1] multiplies how often things happen
 * @property {number} [breathRate=1.5] breaths per second
 * @property {number} [breathAmp=0.014]
 * @property {number} [glanceDistance=5] metres: the bird looks at the visitor within this range
 * @property {number} [glanceBias=0.55] share of head snaps that target the visitor when near
 * @property {number} [maxYaw=1.3] head yaw limit, radians
 * @property {number[]} [headInterval=[0.5, 2.6]] seconds between head snaps
 * @property {number[]} [blinkInterval=[1.8, 5.5]]
 * @property {number[]} [tailInterval=[3, 10]]
 * @property {number[]} [wingInterval=[7, 18]]
 * @property {number[]} [shiftInterval=[5, 13]]
 * @property {number[]} [hopInterval=[22, 55]] rare hop-turn on the perch
 * @property {number} [tailAmp=1] multiplies tail flick amplitude
 * @property {number[]} [tailHold=[0.12, 0.22]] seconds the flicked tail stays up
 * @property {number} [wingAmp=1] multiplies wing flick amplitude
 * @property {number[]} [wingHold=[0.3, 0.55]] seconds the wings stay flared
 * @property {number[]} [bobInterval] if set, a quick forward bob of the whole body happens at these intervals
 * @property {number[]} [tossInterval] if set, the head is thrown up (bill toss) at these intervals
 */

/**
 * @typedef {object} LizardIdlePreset
 * @property {number} [seed=1]
 * @property {number} [activity=1]
 * @property {number} [breathRate=0.28]
 * @property {number} [breathAmp=0.02]
 * @property {number} [glanceDistance=4]
 * @property {number} [glanceBias=0.5]
 * @property {number[]} [headInterval=[9, 24]] seconds between slow head raises/turns
 * @property {number[]} [headHold=[2.5, 6]]
 * @property {number[]} [flickInterval=[7, 20]] seconds between tongue-flick bursts
 * @property {number[]} [tailInterval=[10, 28]]
 * @property {number[]} [stepInterval=[45, 100]] rare tiny repositioning
 */

/**
 * Creates the idle animator for an animal built by `createPasserine` / `createLizard`.
 * @param {{kind: 'passerine'|'lizard', object: THREE.Object3D, rig: THREE.Object3D, parts: Record<string, any>, size: number}} animal
 * @param {BirdIdlePreset|LizardIdlePreset} [preset]
 * @returns {{update: (dt: number, time: number, cameraPos?: THREE.Vector3) => void}}
 */
export function createIdleAnimator(animal, preset = {}) {
  return animal.kind === 'lizard' ? lizardIdle(animal, preset) : birdIdle(animal, preset);
}

function birdIdle(animal, preset) {
  const rng = mulberry32((preset.seed ?? 1) * 7919 + 13);
  const { body, head, tail, wingL, wingR, lidL, lidR } = animal.parts;
  const rig = animal.rig;
  const S = animal.size;
  const act = preset.activity ?? 1;
  const breathRate = preset.breathRate ?? 1.5, breathAmp = preset.breathAmp ?? 0.014;
  const glanceDist = preset.glanceDistance ?? 5, glanceBias = preset.glanceBias ?? 0.55;
  const maxYaw = preset.maxYaw ?? 1.3;
  const headI = preset.headInterval ?? [0.5, 2.6], blinkI = preset.blinkInterval ?? [1.8, 5.5];
  const tailI = preset.tailInterval ?? [3, 10], wingI = preset.wingInterval ?? [7, 18];
  const shiftI = preset.shiftInterval ?? [5, 13], hopI = preset.hopInterval ?? [22, 55];
  const tailAmp = preset.tailAmp ?? 1, tailHold = preset.tailHold ?? [0.12, 0.22];
  const wingAmp = preset.wingAmp ?? 1, wingHold = preset.wingHold ?? [0.3, 0.55];
  const bobI = preset.bobInterval ?? null, tossI = preset.tossInterval ?? null;
  const headRestY = head.position.y;
  head.rotation.order = 'YXZ';

  let clock = rng() * 30;
  let nextBob = bobI ? clock + between(rng, bobI) : 1e12, bobP = -1;
  let nextToss = tossI ? clock + between(rng, tossI) : 1e12, tossRelease = -1;
  let breathPh = rng();
  let nextHead = clock + 0.4 + rng() * 1.5;
  let nextBlink = clock + 0.8 + rng() * 2;
  let blinkP = -1, blinkDur = 0.15, blinkAgain = false;
  let nextTail = clock + between(rng, tailI);
  let tailRelease = -1;
  let nextWing = clock + between(rng, wingI);
  let wingRelease = -1, wingBias = 0;
  let nextShift = clock + between(rng, shiftI);
  let nextHop = clock + between(rng, hopI) * 0.6;
  let hopP = -1, hopY0 = 0, hopY1 = 0, hopDur = 0.3, rigYaw = 0;
  let yawT = 0, pitchT = 0, rollT = 0, tailT = 0, tailYawT = 0, flareT = 0, rollBodyT = 0, pitchBodyT = 0, shiftX = 0;
  const hYaw = spring(), hPitch = spring(), hRoll = spring();
  const tPitch = spring(), tYaw = spring(), flare = spring(), bRoll = spring(), bPitch = spring(), bShift = spring();

  /** Head yaw/pitch towards the camera in rig space; returns false if out of reach. Writes camYaw/camPitch. */
  let camYaw = 0, camPitch = 0, camDist = 1e9;
  function readCamera(cam) {
    if (!cam) { camDist = 1e9; return false; }
    _cam.copy(cam);
    rig.worldToLocal(_cam);
    const hx = head.position.x, hy = head.position.y, hz = head.position.z;
    const dx = _cam.x - hx, dy = _cam.y - hy, dz = _cam.z - hz;
    const hd = Math.hypot(dx, dz);
    camDist = Math.hypot(dx, dy, dz) * (animal.object.scale.x || 1) * 1;
    camYaw = Math.atan2(dx, dz);
    camPitch = -Math.atan2(dy, hd + 1e-6);
    return Math.abs(camYaw) < maxYaw + 0.5;
  }

  function pickHead(cam) {
    const reach = readCamera(cam);
    if (reach && camDist < glanceDist && rng() < glanceBias) {
      yawT = clamp(camYaw + (rng() - 0.5) * 0.18, -maxYaw, maxYaw);
      pitchT = clamp(camPitch + (rng() - 0.5) * 0.1, -0.5, 0.35);
      rollT = (rng() - 0.5) * (rng() < 0.4 ? 0.5 : 0.12);
      return 0.9 + rng() * 1.6; // watching holds a little longer
    }
    const r = rng();
    yawT = Math.sign(rng() - 0.5) * r * r * 1.2 * maxYaw * 0.9;
    pitchT = -0.3 + rng() * 0.5;
    rollT = rng() < 0.3 ? (rng() - 0.5) * 0.6 : (rng() - 0.5) * 0.1;
    return between(rng, headI) / act;
  }

  return {
    update(dt, time, cam) {
      dt = Math.min(dt, 0.1);
      if (!(dt > 0)) return;
      clock += dt;

      // breathing
      breathPh += dt * breathRate * (1 + 0.12 * Math.sin(clock * 0.31));
      const br = Math.sin(breathPh * 6.2831853);

      // head snaps
      if (clock >= nextHead) {
        nextHead = clock + pickHead(cam);
        if (rng() < 0.22) nextHead = Math.min(nextHead, clock + 0.25 + rng() * 0.35); // quick double look
      }
      if (clock >= nextToss) {
        pitchT = -0.55 - rng() * 0.3; yawT = clamp(yawT * 0.5, -0.4, 0.4); tossRelease = clock + 0.35 + rng() * 0.3;
        nextHead = tossRelease + 0.1; nextToss = clock + between(rng, tossI) / act;
      }
      if (tossRelease > 0 && clock >= tossRelease) { pitchT = 0.05; tossRelease = -1; }
      stepSpring(hYaw, yawT, 26, 0.85, dt);
      stepSpring(hPitch, pitchT, 26, 0.85, dt);
      stepSpring(hRoll, rollT, 22, 0.9, dt);

      // blinks (a double blink now and then)
      if (blinkP < 0 && clock >= nextBlink) { blinkP = 0; blinkDur = 0.12 + rng() * 0.06; blinkAgain = rng() < 0.18; }
      let lid = 0;
      if (blinkP >= 0) {
        blinkP += dt / blinkDur;
        if (blinkP >= 1) {
          blinkP = -1;
          nextBlink = blinkAgain ? clock + 0.16 : clock + between(rng, blinkI) / Math.max(0.5, act);
          blinkAgain = false;
        } else lid = Math.pow(Math.sin(blinkP * Math.PI), 0.7) * 1.5;
      }

      // tail flick
      if (clock >= nextTail) {
        tailT = (0.18 + rng() * 0.2) * tailAmp; tailYawT = (rng() - 0.5) * 0.35; tailRelease = clock + between(rng, tailHold);
        nextTail = clock + between(rng, tailI) / act;
      }
      if (tailRelease > 0 && clock >= tailRelease) { tailT = 0; tailYawT *= 0.3; tailRelease = -1; }
      stepSpring(tPitch, tailT, 30, 0.45, dt);
      stepSpring(tYaw, tailYawT, 20, 0.6, dt);

      // wing shuffle
      if (clock >= nextWing) {
        flareT = (0.12 + rng() * 0.12) * wingAmp; wingBias = (rng() - 0.5) * 0.8; wingRelease = clock + between(rng, wingHold);
        nextWing = clock + between(rng, wingI) / act;
      }
      if (wingRelease > 0 && clock >= wingRelease) { flareT = 0; wingRelease = -1; }
      stepSpring(flare, flareT, 22, 0.42, dt);

      // weight shift
      if (clock >= nextShift) {
        rollBodyT = (rng() - 0.5) * 0.07; pitchBodyT = (rng() - 0.5) * 0.04; shiftX = (rng() - 0.5) * 0.0025 * S;
        nextShift = clock + between(rng, shiftI);
      }
      let bob = 0;
      if (bobP < 0 && clock >= nextBob) bobP = 0;
      if (bobP >= 0) {
        bobP += dt / 0.4;
        if (bobP >= 1) { bobP = -1; nextBob = clock + between(rng, bobI) / act; }
        else bob = Math.sin(bobP * Math.PI);
      }
      stepSpring(bRoll, rollBodyT, 4, 1, dt);
      stepSpring(bPitch, pitchBodyT, 4, 1, dt);
      stepSpring(bShift, shiftX, 4, 1, dt);

      // rare hop-turn on the perch
      let hopH = 0, hopFlare = 0;
      if (hopP < 0 && clock >= nextHop) {
        hopP = 0; hopDur = 0.26 + rng() * 0.08; hopY0 = rigYaw;
        const reach = readCamera(cam);
        let dy = (rng() < 0.5 ? -1 : 1) * (0.5 + rng() * 0.9);
        if (reach && camDist < glanceDist && rng() < 0.6) dy = clamp(camYaw, -1.1, 1.1);
        if (Math.abs(rigYaw + dy) > 1.9) dy = -dy; // never wander round more than ~110 degrees from the start
        hopY1 = rigYaw + dy;
        yawT = dy * 0.7; pitchT = -0.05; // the head leads the turn
        nextHead = clock + 0.5;
      }
      if (hopP >= 0) {
        hopP += dt / hopDur;
        if (hopP >= 1) { hopP = -1; rigYaw = hopY1; nextHop = clock + between(rng, hopI) / act; yawT = 0; }
        else {
          rigYaw = hopY0 + (hopY1 - hopY0) * ease(hopP);
          hopH = 4 * hopP * (1 - hopP) * 0.011 * S;
          hopFlare = Math.sin(hopP * Math.PI) * 0.3;
        }
      }

      // ---- apply ----
      const k = breathAmp * br;
      body.scale.set(1 + k * 0.5, 1 + k, 1 + k * 0.6);
      head.position.y = headRestY + k * 0.012 * S * 10;
      head.rotation.set(hPitch.x + k * 0.5, hYaw.x, hRoll.x);
      lidL.visible = lidR.visible = lid > 0.03; // open lids stay hidden inside the head
      lidL.rotation.z = -lid; lidR.rotation.z = lid;
      tail.rotation.set(tPitch.x + k * 0.8 + hopFlare * 0.4, tYaw.x, 0);
      const fl = flare.x + hopFlare;
      wingL.rotation.set(-fl * 0.15, -fl * (1 + wingBias), 0);
      wingR.rotation.set(-fl * 0.15, fl * (1 - wingBias), 0);
      rig.rotation.set(bPitch.x + bob * 0.16, rigYaw, bRoll.x);
      rig.position.set(bShift.x, hopH, 0);
    },
  };
}

function lizardIdle(animal, preset) {
  const rng = mulberry32((preset.seed ?? 1) * 6007 + 5);
  const { body, head, jaw, tongue, tail } = animal.parts;
  const rig = animal.rig;
  const act = preset.activity ?? 1;
  const breathRate = preset.breathRate ?? 0.28, breathAmp = preset.breathAmp ?? 0.02;
  const glanceDist = preset.glanceDistance ?? 4, glanceBias = preset.glanceBias ?? 0.5;
  const headI = preset.headInterval ?? [9, 24], headHold = preset.headHold ?? [2.5, 6];
  const flickI = preset.flickInterval ?? [7, 20], tailI = preset.tailInterval ?? [10, 28], stepI = preset.stepInterval ?? [45, 100];
  const bend = animal.tailBend; // {apply(sway)} writes the bent tail geometry
  const headRestY = head.position.y;
  head.rotation.order = 'YXZ';

  let clock = rng() * 40;
  let breathPh = rng();
  let nextHead = clock + 2 + rng() * 5, headReturn = -1;
  let yawT = 0, pitchT = 0, rollT = 0;
  let nextFlick = clock + 2 + rng() * 8, flicksLeft = 0, flickP = -1, flickDur = 0.55, flickSeed = 0;
  let nextTail = clock + between(rng, tailI), tailT = 0, tailRelease = -1, lastSway = 1e9;
  let nextStep = clock + between(rng, stepI) * 0.6, stepP = -1, stepDur = 1.8, stepDist = 0, stepFrom = 0, stepYaw = 0;
  let posZ = 0;
  const hYaw = spring(), hPitch = spring(), hRoll = spring(), sway = spring(), jawS = spring(), gaitRoll = spring();

  let camYaw = 0, camPitch = 0, camDist = 1e9;
  function readCamera(cam) {
    if (!cam) { camDist = 1e9; return false; }
    _cam.copy(cam);
    rig.worldToLocal(_cam);
    const dx = _cam.x - head.position.x, dy = _cam.y - head.position.y, dz = _cam.z - head.position.z;
    camDist = Math.hypot(dx, dy, dz) * (animal.object.scale.x || 1);
    camYaw = Math.atan2(dx, dz);
    camPitch = -Math.atan2(dy, Math.hypot(dx, dz) + 1e-6);
    return Math.abs(camYaw) < 1.4;
  }

  return {
    update(dt, time, cam) {
      dt = Math.min(dt, 0.1);
      if (!(dt > 0)) return;
      clock += dt;
      breathPh += dt * breathRate * (1 + 0.1 * Math.sin(clock * 0.17));
      const br = Math.sin(breathPh * 6.2831853);

      // slow head raise / turn, held, then relaxed
      if (clock >= nextHead) {
        const reach = readCamera(cam);
        if (reach && camDist < glanceDist && rng() < glanceBias) {
          yawT = clamp(camYaw, -0.75, 0.75); pitchT = clamp(camPitch - 0.08, -0.4, 0.1);
        } else {
          yawT = (rng() - 0.5) * 1.1; pitchT = -(0.06 + rng() * 0.2);
        }
        rollT = (rng() - 0.5) * 0.1;
        headReturn = clock + between(rng, headHold);
        nextHead = clock + between(rng, headI) / act;
      }
      if (headReturn > 0 && clock >= headReturn) {
        yawT = yawT * 0.25; pitchT = 0; rollT = 0; headReturn = -1;
      }
      stepSpring(hYaw, yawT, 3.2, 1, dt);
      stepSpring(hPitch, pitchT, 3.2, 1, dt);
      stepSpring(hRoll, rollT, 3, 1, dt);

      // tongue-flick bursts: jaw opens a few degrees, the forked tongue shoots out and back
      if (flickP < 0 && clock >= nextFlick) {
        if (flicksLeft <= 0) flicksLeft = 1 + Math.floor(rng() * 3);
        flickP = 0; flickDur = 0.5 + rng() * 0.15; flickSeed = rng() * 6.28; flicksLeft--;
      }
      let ext = 0, open = 0;
      if (flickP >= 0) {
        flickP += dt / flickDur;
        if (flickP >= 1) {
          flickP = -1;
          nextFlick = flicksLeft > 0 ? clock + 0.35 + rng() * 0.5 : clock + between(rng, flickI) / act;
        } else {
          const p = flickP;
          open = ease(clamp(p / 0.12, 0, 1)) * (1 - ease(clamp((p - 0.62) / 0.3, 0, 1)));
          ext = ease(clamp((p - 0.08) / 0.14, 0, 1)) * (1 - ease(clamp((p - 0.45) / 0.15, 0, 1)));
        }
      }
      stepSpring(jawS, open * 0.11, 30, 0.9, dt);
      const tv = ext > 0.01;
      tongue.visible = tv;
      if (tv) {
        tongue.scale.set(1, 1, Math.max(0.02, ext));
        tongue.rotation.set(Math.sin(flickP * 22 + flickSeed) * 0.22 - 0.05, Math.sin(flickP * 31 + flickSeed) * 0.18, 0);
      }

      // tail sweep
      if (clock >= nextTail) {
        tailT = (rng() < 0.5 ? -1 : 1) * (0.1 + rng() * 0.16); tailRelease = clock + 1.6 + rng() * 2.4;
        nextTail = clock + between(rng, tailI) / act;
      }
      if (tailRelease > 0 && clock >= tailRelease) { tailT = (rng() - 0.5) * 0.04; tailRelease = -1; }
      stepSpring(sway, tailT, 1.7, 0.8, dt);
      const swayNow = sway.x + Math.sin(clock * 0.47) * 0.012;
      if (bend && Math.abs(swayNow - lastSway) > 0.0004) { bend.apply(swayNow); lastSway = swayNow; }

      // rare tiny repositioning: a few centimetres with a slow walking sway
      if (stepP < 0 && clock >= nextStep) {
        stepP = 0; stepDur = 1.6 + rng() * 0.8; stepFrom = posZ;
        stepDist = (posZ > 0.04 ? -1 : posZ < -0.04 ? 1 : (rng() < 0.6 ? 1 : -1)) * (0.03 + rng() * 0.05);
        stepYaw = (rng() - 0.5) * 0.12;
      }
      let gait = 0, yawOff = 0;
      if (stepP >= 0) {
        stepP += dt / stepDur;
        if (stepP >= 1) { stepP = -1; posZ = stepFrom + stepDist; nextStep = clock + between(rng, stepI) / act; }
        else {
          posZ = stepFrom + stepDist * ease(stepP);
          gait = Math.sin(stepP * 6.2831853 * 3) * 0.03 * Math.sin(stepP * Math.PI);
          yawOff = stepYaw * Math.sin(stepP * Math.PI);
        }
      }
      stepSpring(gaitRoll, gait, 14, 0.8, dt);

      // ---- apply ----
      const k = breathAmp * br;
      body.scale.set(1 + k, 1 + k * 0.7, 1 + k * 0.15);
      head.position.y = headRestY + k * 0.1;
      head.rotation.set(hPitch.x - jawS.x * 0.15 + k * 0.12, hYaw.x, hRoll.x);
      jaw.rotation.x = jawS.x + k * 0.05;
      rig.position.z = posZ;
      rig.rotation.set(0, yawOff, gaitRoll.x);
    },
  };
}
