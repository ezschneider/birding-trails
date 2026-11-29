import * as THREE from 'three';

/**
 * Standard flora material. Stays a plain Three material so other systems can patch it with
 * `onBeforeCompile` (fog, wind). Works for InstancedMesh (no extra setup needed).
 * Reads the geometry `color` attribute when `vertexColors` is on.
 * @param {object} [o]
 * @param {boolean} [o.vertexColors=true]
 * @param {number} [o.roughness=0.85]
 * @param {number} [o.metalness=0]
 * @param {number} [o.translucency=0] 0..1 fake subsurface glow (adds a faint warm emissive
 *   so leaves do not go black when backlit; approximation, no extra shader code)
 * @param {boolean} [o.lambert=false] use MeshLambertMaterial (cheaper, no specular)
 * @param {THREE.Side} [o.side=THREE.FrontSide] geometry already ships back faces for cards
 * @param {THREE.Texture|null} [o.map=null]
 * @param {number|string|THREE.Color} [o.color=0xffffff] tint multiplied with vertex colours
 * @returns {THREE.MeshStandardMaterial|THREE.MeshLambertMaterial}
 */
export function createFloraMaterial(o = {}) {
  const common = {
    vertexColors: o.vertexColors !== false,
    color: o.color ?? 0xffffff,
    map: o.map ?? null,
    side: o.side ?? THREE.FrontSide,
  };
  const mat = o.lambert
    ? new THREE.MeshLambertMaterial(common)
    : new THREE.MeshStandardMaterial({ ...common, roughness: o.roughness ?? 0.85, metalness: o.metalness ?? 0 });
  const t = o.translucency ?? 0;
  if (t > 0) {
    mat.emissive = new THREE.Color(0x4a6a20).multiplyScalar(0.25 * Math.min(1, t));
  }
  mat.userData.flora = true;
  return mat;
}
