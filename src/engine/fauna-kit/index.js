/**
 * Fauna kit: biome-agnostic procedural animals (no assets) with natural idle behaviour.
 *
 * ```js
 * const bird = createPasserine(rng, { colors: {...} });          // geometry + parts
 * const animal = animate(bird, { seed: 3 }, { displayScale: 1.6 }); // Animal: { object, height, length, perch, update, dispose }
 * scene.add(animal.object);                                       // origin = contact point, facing +Z
 * // every frame: animal.update(dt, elapsedSeconds, camera.position)
 * ```
 */
import { createIdleAnimator } from './idle.js';

export { createPasserine, PASSERINE_DEFAULTS } from './passerine.js';
export { createToucan } from './toucan.js';
export { createLizard, LIZARD_DEFAULTS } from './lizard.js';
export { createIdleAnimator } from './idle.js';
export { createFaunaMaterial } from './material.js';
export { createFaunaDebugSpot } from './debug-spot.js';

/**
 * @typedef {object} Animal
 * @property {import('three').Object3D} object root; origin = contact point (feet on perch / belly on ground), facing +Z
 * @property {number} height metres, for camera framing
 * @property {number} length metres
 * @property {'branch'|'ground'|'trunk'|'water'} perch
 * @property {number} [displayScale] optional enlargement the gallery applies to `object`
 * @property {(dt: number, time: number, cameraPos: import('three').Vector3) => void} update per-frame, allocation-free
 * @property {() => void} dispose
 */

/**
 * Wraps a generated animal with its idle animator into the {@link Animal} interface.
 * @param {ReturnType<typeof import('./passerine.js').createPasserine>|ReturnType<typeof import('./lizard.js').createLizard>} base
 * @param {object} [idlePreset] see `createIdleAnimator`
 * @param {{displayScale?: number, perch?: Animal['perch']}} [extra]
 * @returns {Animal}
 */
export function animate(base, idlePreset = {}, extra = {}) {
  const idle = createIdleAnimator(base, idlePreset);
  return {
    object: base.object,
    height: base.height,
    length: base.length,
    perch: extra.perch ?? base.perch,
    displayScale: extra.displayScale ?? 1,
    update(dt, time, cameraPos) { idle.update(dt, time, cameraPos); },
    dispose: base.dispose,
  };
}
