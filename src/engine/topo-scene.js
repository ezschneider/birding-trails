import * as THREE from 'three';
import { applyTopo, applyTopoFoliage, topoUniforms } from './shaders/topo.js';

/**
 * Growth choreography. The ground and the stream follow the shared `uTopoMix` (the watercolour look is driven by it).
 * Plants get their own copy of the mix and leave topo mode in windows of the overall progress t = 1 - mix:
 * trees (trunks together with their crowns) first, then understory, then the lianas (only once their host trees are
 * in), litter and ground cover last. Nothing 3D appears before t = 0.4 (the map phase).
 */
const LAYERS = { tree: [0.4, 0.7], under: [0.6, 0.85], liana: [0.72, 0.88], litter: [0.75, 1.0] };
const TRUNK_GROW = new THREE.Vector2(0, 0.6);
const CROWN_GROW = new THREE.Vector2(0.5, 1);
const layerMix = Object.fromEntries(Object.keys(LAYERS).map((k) => [k, { value: 1 }]));
const smooth = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

/**
 * Per-material facts gathered over every mesh that uses it (a material is shared by many meshes and LODs, so the layer
 * must come from all of them, not from whichever is wired first).
 * @type {WeakMap<THREE.Material, {maxH: number, leafy: boolean, instanced: boolean, liana: boolean}>}
 */
const matInfo = new WeakMap();
function noteMesh(o, mat) {
  const g = o.geometry;
  if (g && !g.boundingBox) g.computeBoundingBox();
  const bb = g?.boundingBox;
  const h = bb ? bb.max.y - bb.min.y : 0;
  const wide = bb ? Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) : 0;
  const leafy = !!(mat.userData.foliage || mat.map);
  const i = matInfo.get(mat) ?? { maxH: 0, leafy, instanced: false, liana: false };
  i.maxH = Math.max(i.maxH, h);
  i.instanced ||= !!o.isInstancedMesh;
  // Lianas are one merged cord mesh spanning the whole forest: bare, not instanced, enormous.
  if (!o.isInstancedMesh && !leafy && wide > 40) i.liana = true;
  matInfo.set(mat, i);
}
function classify(mat) {
  const i = matInfo.get(mat);
  if (!i) return 'litter';
  if (i.liana) return 'liana';
  if (!i.instanced && i.maxH < 6) return 'litter'; // props, stations, fauna
  if (i.leafy) return i.maxH > 6 ? 'tree' : i.maxH > 1.2 ? 'under' : 'litter';
  return i.maxH > 5 ? 'tree' : i.maxH > 1 ? 'under' : 'litter';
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
    const leafy = !!(mat.userData.foliage || mat.map);
    mat.onBeforeCompile = function onBeforeCompile(shader, renderer) {
      shader.uniforms.uTopoMix = layerMix[layer];
      // Trees: the trunk shoots up first (first 60% of the plant's own growth), the crown follows (last 50%).
      if (layer === 'tree') shader.uniforms.uTopoGrow = { value: leafy ? CROWN_GROW : TRUNK_GROW };
      // Growth stays off the trail and the station dots until the map phase is over (see the foliage shader).
      const surf = ground.material.userData.surface;
      if (surf && layer !== 'litter') {
        shader.uniforms.uTopoMap = surf.uSurfaceMap;
        shader.uniforms.uTopoBounds = surf.uSurfaceBounds;
        shader.uniforms.uTopoTrailGuard = { value: 1 };
      }
      prev.call(this, shader, renderer);
    };
  }

  function wireMaterial(mat, kind, o) {
    if (!mat || mat.userData.topoWired) return;
    mat.userData.topoWired = true;
    if (kind === 'ground') applyTopo(mat, { kind: 'terrain' });
    else if (kind === 'water') applyTopo(mat, { kind: 'water' });
    else { applyTopoFoliage(mat); useLayer(mat, classify(mat)); }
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
    const found = [];
    const stack = [root];
    while (stack.length) {
      const o = stack.pop();
      if (o.userData.noTopo) continue;
      found.push(o);
      for (let i = 0; i < o.children.length; i++) stack.push(o.children[i]);
    }
    for (const o of found) if (o.isMesh && o.material && o !== ground) for (const m of Array.isArray(o.material) ? o.material : [o.material]) noteMesh(o, m);
    for (const o of found) wireObject(o);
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
      const si = smooth(0.5, 0.8, t);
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
