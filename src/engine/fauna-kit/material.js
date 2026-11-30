import * as THREE from 'three';
import '../shaders/shared.js'; // installs the shared fog / tone-mapping chunks every material compiles with

/**
 * Skin material for fauna: vertex colours multiplied by an optional generated map. A plain Three material, so the
 * shared fog and tone-mapping patch (shaders/shared.js) and the scene lights apply like for any other object.
 * @param {object} [o]
 * @param {THREE.Texture|null} [o.map] skin texture (feathers, scales)
 * @param {number} [o.roughness=0.7]
 * @param {number} [o.metalness=0]
 * @param {number} [o.sheen=0] 0..1; > 0 switches to MeshPhysicalMaterial with a soft sheen (iridescent feathers)
 * @param {number|string} [o.sheenColor=0xbfeee0]
 * @returns {THREE.MeshStandardMaterial}
 */
export function createFaunaMaterial(o = {}) {
  const common = { vertexColors: true, map: o.map ?? null, roughness: o.roughness ?? 0.7, metalness: o.metalness ?? 0 };
  let m;
  if ((o.sheen ?? 0) > 0) {
    m = new THREE.MeshPhysicalMaterial({
      ...common, sheen: o.sheen, sheenRoughness: 0.5, sheenColor: new THREE.Color(o.sheenColor ?? 0xbfeee0),
    });
  } else {
    m = new THREE.MeshStandardMaterial(common);
  }
  m.userData.fauna = true;
  return m;
}
