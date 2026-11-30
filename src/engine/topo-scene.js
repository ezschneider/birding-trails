import * as THREE from 'three';
import { applyTopo, applyTopoFoliage, topoUniforms } from './shaders/topo.js';

/** Mix value above which objects that cannot dissolve (beams, glow sprites, particles) are hidden. */
const HIDE_ABOVE = 0.97;

/**
 * Wires the topo ("paper map") mode into every material of a scene, generically:
 * - the ground mesh gets `applyTopo` (terrain), water meshes `applyTopo(.., {kind: 'water'})`;
 * - every other mesh material gets `applyTopoFoliage` (plants grow in as the mix goes to 0);
 * - sprites, points and custom ShaderMaterials (beams, halos) cannot dissolve: they are hidden while the mix is above 0.97;
 * - objects flagged `object.userData.noTopo = true` (and their children) are left alone.
 * Objects added to the scene later (stations, fauna) are wired automatically through the `childadded` event.
 *
 * @param {THREE.Scene} scene
 * @param {{ground: THREE.Mesh, water?: Iterable<THREE.Object3D>}} o ground: the terrain mesh; water: the stream / lagoon meshes
 * @returns {{
 *   setMix: (m: number) => void,
 *   getMix: () => number,
 *   wire: (root: THREE.Object3D) => void,
 *   dispose: () => void
 * }} `setMix` only writes the shared `uTopoMix` uniform and toggles visibility; it never allocates.
 */
export function createTopoScene(scene, { ground, water = [] }) {
  const waterSet = new Set(water);
  /** @type {THREE.Object3D[]} */
  const hideList = [];
  let mix = topoUniforms.uTopoMix.value;

  function wireMaterial(mat, kind) {
    if (!mat || mat.userData.topoWired) return;
    mat.userData.topoWired = true;
    if (kind === 'ground') applyTopo(mat, { kind: 'terrain' });
    else if (kind === 'water') applyTopo(mat, { kind: 'water' });
    else applyTopoFoliage(mat);
  }

  function wireObject(o) {
    if (o.userData.noTopo) return false; // skip the subtree
    const mat = o.material;
    if (mat && (o.isMesh || o.isPoints || o.isSprite || o.isLine)) {
      const list = Array.isArray(mat) ? mat : [mat];
      if (o === ground) wireMaterial(mat, 'ground');
      else if (waterSet.has(o) && o.isMesh && list.every((m) => m.isShaderMaterial)) for (const m of list) wireMaterial(m, 'water');
      else if (o.isMesh && !list.some((m) => m.isShaderMaterial)) {
        for (const m of list) wireMaterial(m, 'foliage');
      } else if (!hideList.includes(o)) {
        hideList.push(o);
        o.userData.topoHidden = false;
        if (mix > HIDE_ABOVE) o.visible = false;
      }
    }
    return true;
  }

  /** Wires `root` and all its descendants (idempotent), pruning `userData.noTopo` subtrees. */
  function wireTree(root) {
    const stack = [root];
    while (stack.length) {
      const o = stack.pop();
      if (!wireObject(o)) continue;
      for (let i = 0; i < o.children.length; i++) stack.push(o.children[i]);
    }
  }

  const onChildAdded = (e) => wireTree(e.child);
  wireTree(scene);
  scene.addEventListener('childadded', onChildAdded);

  return {
    setMix(m) {
      mix = m < 0 ? 0 : m > 1 ? 1 : m;
      topoUniforms.uTopoMix.value = mix;
      const hide = mix > HIDE_ABOVE;
      for (let i = 0; i < hideList.length; i++) {
        const o = hideList[i];
        if (hide) { if (o.visible) { o.userData.topoHidden = true; o.visible = false; } }
        else if (o.userData.topoHidden) { o.userData.topoHidden = false; o.visible = true; }
      }
    },
    getMix: () => mix,
    wire: wireTree,
    dispose() {
      scene.removeEventListener('childadded', onChildAdded);
      hideList.length = 0;
    },
  };
}
