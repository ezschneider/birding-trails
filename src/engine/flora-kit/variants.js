import { mulberry32 } from '../util/rng.js';

/**
 * Species = K pre-generated geometry variants (+ optional simplified far versions).
 * `toInstancedMeshes` (scatter.js) turns a species into K InstancedMeshes per spatial cell.
 *
 * @typedef {object} Species
 * @property {import('three').BufferGeometry[]} near K detailed variants
 * @property {import('three').BufferGeometry[]|null} far K simplified variants (same seeds), or null
 * @property {import('three').BufferGeometry[]|null} [impostor] K very cheap stand-ins (e.g. a few cluster cards, a crossed card), or null
 * @property {number} [impostorDistance] metres beyond which `impostor` replaces `far` (Infinity = never)
 * @property {number} lodDistance metres beyond which `far` replaces `near` (Infinity = never)
 * @property {number} cullDistance metres beyond which the species is not drawn (Infinity = never)
 */

/** Distance multiplier per renderer quality level. */
export const QUALITY_DISTANCE_SCALE = { high: 1, medium: 0.75, low: 0.5 };

/** LOD-switch distance multiplier per quality level (cull distances use QUALITY_DISTANCE_SCALE). Pass as 2nd arg of layer.setDistanceScale. */
export const QUALITY_LOD_SCALE = { high: 1, medium: 0.8, low: 0.6 };

/**
 * Generates `count` variants of a generator using different seeds (deterministic).
 * @template P
 * @param {(rng: () => number, params: P) => import('three').BufferGeometry} generator e.g. createPalm
 * @param {number} count
 * @param {P|((i: number) => P)} [params] shared params, or a function giving params per variant
 * @param {number} [seed=1] base seed
 * @returns {import('three').BufferGeometry[]}
 */
export function makeVariants(generator, count, params = /** @type {any} */ ({}), seed = 1) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const rng = mulberry32((seed * 7919 + i * 104729 + 17) >>> 0);
    out.push(generator(rng, typeof params === 'function' ? params(i) : params));
  }
  return out;
}

/**
 * Builds a species with an optional LOD: far variants are generated from the same seeds with
 * simplified params (fewer leaves/segments), so silhouettes match.
 * @template P
 * @param {object} o
 * @param {(rng: () => number, params: P) => import('three').BufferGeometry} o.generator
 * @param {P} [o.params]
 * @param {number} [o.variants=3] K; keep small (2-4): draw calls = K x occupied cells
 * @param {number} [o.seed=1]
 * @param {(near: P) => P} [o.farParams] returns simplified params; omit for no far LOD
 * @param {number} [o.lodDistance=40] switch to far variants beyond this distance (needs farParams)
 * @param {(near: P) => P} [o.impostorParams] params of the cheapest stand-in (same seeds); omit for none
 * @param {number} [o.impostorDistance=lodDistance*2.2] switch to impostor beyond this distance
 * @param {number} [o.cullDistance=Infinity] stop drawing beyond this distance (metres)
 * @returns {Species}
 */
export function createSpecies(o) {
  const params = o.params ?? /** @type {any} */ ({});
  const k = o.variants ?? 3, seed = o.seed ?? 1;
  const near = makeVariants(o.generator, k, params, seed);
  const far = o.farParams ? makeVariants(o.generator, k, o.farParams(params), seed) : null;
  const lodDistance = o.lodDistance ?? 40;
  const impostor = o.impostorParams ? makeVariants(o.generator, k, o.impostorParams(params), seed) : null;
  return {
    near, far, impostor,
    impostorDistance: impostor ? (o.impostorDistance ?? lodDistance * 2.2) : Infinity,
    lodDistance: far ? lodDistance : Infinity,
    cullDistance: o.cullDistance ?? Infinity,
  };
}
