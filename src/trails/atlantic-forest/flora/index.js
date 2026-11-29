import { createEnv } from './env.js';
import { buildCanopyTrees } from './canopy-tree.js';
import { buildBromeliads } from './bromeliad.js';
import { buildTreeFerns } from './tree-fern.js';
import { buildJucaraPalms } from './jucara-palm.js';
import { buildCecropias } from './cecropia.js';
import { buildLianas } from './liana.js';
import { buildUnderstory } from './understory.js';
import { buildForestFloor } from './forest-floor.js';

/**
 * Builds the Atlantic Forest vegetation. Returns the Object3D list (as the trail contract asks) with
 * extra properties the world uses:
 *  - `update(cameraPosition)`: per-frame LOD / distance culling (allocation-free)
 *  - `setQuality(q)`: re-scales cull distances ('high'|'medium'|'low')
 *  - `colliders`: `{x, z, radius}[]` of thick trunks, for the controls
 *  - `dispose()`
 * @param {{quality?: 'high'|'medium'|'low'}} ctx
 * @param {object} terrain
 * @returns {import('three').Object3D[] & {update:Function, setQuality:Function, colliders:object[], dispose:Function}}
 */
export function buildFlora(ctx, terrain) {
  const env = createEnv(ctx, terrain);
  const canopy = buildCanopyTrees(env);
  const parts = [
    canopy,
    buildBromeliads(env, canopy.trees),
    buildTreeFerns(env),
    buildJucaraPalms(env),
    buildCecropias(env),
    buildLianas(env, canopy.trees),
    buildUnderstory(env),
    buildForestFloor(env, canopy.trees),
  ];
  const layers = [];
  for (const p of parts) {
    if (p.layers) layers.push(...p.layers); else layers.push(p);
  }
  const out = /** @type {any} */ (layers.map((l) => l.group));
  const apply = (q) => { const s = { high: 1, medium: 0.75, low: 0.5 }[q] ?? 1; const l2 = { high: 1, medium: 0.8, low: 0.6 }[q] ?? 1; for (const l of layers) l.setDistanceScale(s, l2); };
  apply(env.quality);
  out.update = (cam) => { for (let i = 0; i < layers.length; i++) layers[i].update(cam); };
  out.setQuality = apply;
  out.colliders = canopy.colliders;
  out.dispose = () => { for (const l of layers) l.dispose(); };
  return out;
}
