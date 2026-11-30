import * as THREE from 'three';
import { applyTopo, applyTopoFoliage, topoUniforms } from './shaders/topo.js';

/**
 * Growth choreography: each layer has its own copy of `uTopoMix` and leaves topo mode in its own window of the overall
 * progress t = 1 - mix, so the paper first tints toward the forest floor, then trunks rise, crowns follow, then the
 * understory and last the litter / ground cover.
 */
const LAYERS = { ground: [0.0, 0.32], trunk: [0.2, 0.55], crown: [0.3, 0.7], under: [0.45, 0.85], litter: [0.65, 1.0] };
const layerMix = Object.fromEntries(Object.keys(LAYERS).map((k) => [k, { value: 1 }]));
const smooth = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

/** Which growth layer a mesh belongs to: by material kind (leaf atlas / bare) and geometry height. */
function classify(o, mat) {
  const g = o.geometry;
  if (g && !g.boundingBox) g.computeBoundingBox();
  const h = g?.boundingBox ? g.boundingBox.max.y - g.boundingBox.min.y : 0;
  const leafy = !!(mat.userData.foliage || mat.map);
  if (!o.isInstancedMesh && !leafy && h < 6) return 'litter'; // props, stations, fauna
  if (leafy) return h > 6 ? 'crown' : h > 1.2 ? 'under' : 'litter';
  return h > 5 ? 'trunk' : h > 1 ? 'under' : 'litter';
}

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

  /** Gives the material the mix uniform of its growth layer (instead of the shared one). */
  function useLayer(mat, layer) {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = function onBeforeCompile(shader, renderer) {
      shader.uniforms.uTopoMix = layerMix[layer];
      prev.call(this, shader, renderer);
    };
  }

  function wireMaterial(mat, kind, o) {
    if (!mat || mat.userData.topoWired) return;
    mat.userData.topoWired = true;
    if (kind === 'ground') { applyTopo(mat, { kind: 'terrain' }); useLayer(mat, 'ground'); }
    else if (kind === 'water') { applyTopo(mat, { kind: 'water' }); useLayer(mat, 'ground'); } // the stream turns real together with the floor
    else { applyTopoFoliage(mat); useLayer(mat, classify(o, mat)); }
  }

  function wireObject(o) {
    if (o.userData.noTopo) return false; // skip the subtree
    const mat = o.material;
    if (mat && (o.isMesh || o.isPoints || o.isSprite || o.isLine)) {
      const list = Array.isArray(mat) ? mat : [mat];
      if (o === ground) wireMaterial(mat, 'ground', o);
      else if (waterSet.has(o) && o.isMesh && list.every((m) => m.isShaderMaterial)) for (const m of list) wireMaterial(m, 'water', o);
      else if (o.isMesh && !list.some((m) => m.isShaderMaterial)) {
        for (const m of list) wireMaterial(m, 'foliage', o);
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

  /** @type {THREE.DirectionalLight[]} */
  const lights = [];
  scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) lights.push(o); });
  const onChildAdded = (e) => wireTree(e.child);
  wireTree(scene);
  scene.addEventListener('childadded', onChildAdded);

  const api = {
    setMix(m) {
      mix = m < 0 ? 0 : m > 1 ? 1 : m;
      topoUniforms.uTopoMix.value = mix;
      const t = 1 - mix;
      for (const k in LAYERS) layerMix[k].value = 1 - smooth(LAYERS[k][0], LAYERS[k][1], t);
      // Shadows of plants that have not grown yet would fall on the paper: bring them in with the crowns.
      const si = smooth(0.35, 0.85, t);
      for (let i = 0; i < lights.length; i++) lights[i].shadow.intensity = si;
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
  api.setMix(mix); // layer uniforms start in sync with the shared mix
  return api;
}
