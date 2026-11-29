import * as THREE from 'three';

/**
 * @typedef {THREE.MeshLambertMaterial|THREE.MeshStandardMaterial} FoliageMaterial
 * `material.userData.depthMaterial` is the matching MeshDepthMaterial (map + alphaTest) that gives
 * shadows their leaf holes; {@link createFoliageMaterial} also sets `userData.foliage = true`.
 */

/**
 * Alpha-tested (never blended, never sorted) foliage material for atlas geometry.
 * - `map` = atlas texture, `alphaTest` cutout, DoubleSide, vertex colours tint the map.
 * - `alphaToCoverage` smooths cutout edges when the context has MSAA (renderer.js enables it).
 * - A matching depth material is created so shadows have holes; `scatter.toInstancedMeshes` assigns it
 *   as `customDepthMaterial` automatically, otherwise do `mesh.customDepthMaterial = material.userData.depthMaterial`.
 * - Chain-safe: it is a plain material using `onBeforeCompile`; apply fog/wind/moss to BOTH materials with
 *   {@link forEachFoliageMaterial}, e.g. `forEachFoliageMaterial(m, (x) => applyWind(x, {weight: 'attribute'}))`.
 *
 * @param {object} o
 * @param {{texture: THREE.Texture}|THREE.Texture} o.atlas from createLeafAtlas()
 * @param {number} [o.alphaTest=0.5] cutout threshold (lower, e.g. 0.35-0.4, keeps distant leaves from thinning out)
 * @param {THREE.Side} [o.side=THREE.DoubleSide]
 * @param {number} [o.translucency=0] 0..1 warm emissive so leaves do not go black when backlit
 * @param {boolean} [o.alphaToCoverage=true] needs an antialiased context to have any effect
 * @param {boolean} [o.lambert=true] false = MeshStandardMaterial
 * @param {number} [o.roughness=0.9]
 * @param {number|string|THREE.Color} [o.color=0xffffff]
 * @param {boolean} [o.vertexColors=true]
 * @param {boolean} [o.softNormals=false] keep geometry normals on back faces (do not flip them). Required for
 *   createCrownCluster / tree `leaf.cluster` crowns whose normals are spherical, otherwise the far side goes dark.
 * @param {{color: THREE.ColorRepresentation, amount?: number}|null} [o.underside=null] back faces are multiplied
 *   by `color` (amount 0..1, default 0.7): silvery/paler leaf undersides without extra geometry
 * @returns {FoliageMaterial}
 */
export function createFoliageMaterial(o) {
  const map = /** @type {any} */ (o.atlas).texture || o.atlas;
  const alphaTest = o.alphaTest ?? 0.5;
  const side = o.side ?? THREE.DoubleSide;
  const common = {
    map, alphaTest, side, color: o.color ?? 0xffffff, vertexColors: o.vertexColors !== false,
    alphaToCoverage: o.alphaToCoverage !== false, transparent: false,
  };
  const mat = o.lambert === false
    ? new THREE.MeshStandardMaterial({ ...common, roughness: o.roughness ?? 0.9, metalness: 0 })
    : new THREE.MeshLambertMaterial(common);
  const t = o.translucency ?? 0;
  if (t > 0) mat.emissive = new THREE.Color(0x4a6a20).multiplyScalar(0.25 * Math.min(1, t));

  const soft = !!o.softNormals;
  const under = o.underside ? { value: new THREE.Vector4() } : null;
  if (under) {
    const c = new THREE.Color(o.underside.color);
    under.value.set(c.r, c.g, c.b, o.underside.amount ?? 0.7);
  }
  // Chain to whatever hook the material had (the shared-uniform installer on Material.prototype, resolved at
  // compile time so install order does not matter). applyWind/applyMoss chain to this one in turn.
  const ownHook = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') ? mat.onBeforeCompile : null;
  mat.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    const base = ownHook || THREE.Material.prototype.onBeforeCompile;
    if (base) base.call(this, shader, renderer);
    if (under) {
      shader.uniforms.uFoliageUnder = under;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec4 uFoliageUnder;\nvoid main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
  if ( ! gl_FrontFacing ) diffuseColor.rgb *= mix( vec3( 1.0 ), uFoliageUnder.rgb, uFoliageUnder.a );`);
    }
    if (soft) {
      // three flips the normal on back faces for DoubleSide; crown normals are already outward
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    }
  };
  mat.customProgramCacheKey = function customProgramCacheKey() {
    return `foliage|${under ? 'u' : ''}${soft ? 's' : ''}`;
  };

  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest, side: THREE.DoubleSide });
  mat.userData.depthMaterial = depth;
  mat.userData.foliage = true;
  return mat;
}

/**
 * Calls `fn` on a foliage material and on its depth material, so wind/fog/moss patches stay in sync:
 * `forEachFoliageMaterial(mat, (m) => applyWind(m, {weight: 'attribute'}))`.
 * Plain materials (no depth companion) are just passed to `fn`.
 * @param {THREE.Material} material
 * @param {(m: THREE.Material) => void} fn
 */
export function forEachFoliageMaterial(material, fn) {
  fn(material);
  const d = material.userData && material.userData.depthMaterial;
  if (d) fn(d);
}
