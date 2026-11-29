import * as THREE from 'three';
import './shared.js';
import { NOISE_GLSL } from './noise.js';

const MOSS_FRAG = /* glsl */ `
  {
    vec3 mn = normalize( vMossN );
    // world-space noise (independent of UVs and instancing), two scales for patchy clumps
    vec2 mp = vMossP.xz * 1.7 + vMossP.y * 0.9;
    float m1 = atmoFbm( mp * 0.8 + 13.0 );
    float m2 = atmoNoise( vMossP.xz * 9.0 + vMossP.y * 7.0 );
    float up = smoothstep( uMoss.z, uMoss.z + 0.35, mn.y );           // upFacing = threshold on world normal Y
    float cover = clamp( uMoss.x * 1.6 - 0.3 + ( m1 - 0.5 ) * 1.4, 0.0, 1.0 );
    float lowFade = 1.0 - smoothstep( 1.2, 4.5, vMossP.y - uMoss.w ); // thicker near the ground
    float mask = smoothstep( 0.45, 0.62, cover * ( 0.35 + 0.65 * up ) + ( m2 - 0.5 ) * 0.25 ) * mix( 0.55, 1.0, lowFade );
    vec3 mc = uMossColor * ( 0.7 + 0.6 * m2 ) * ( 0.85 + 0.3 * m1 );
    diffuseColor.rgb = mix( diffuseColor.rgb, mc, mask * 0.92 );
  }
`;

/**
 * Adds procedural moss to a material: green patches on upward-facing surfaces and in world-space noise clumps,
 * denser close to the ground. Intended for trunks, logs and rocks. Chain-safe: it calls the previously installed
 * onBeforeCompile (shared uniforms, applyWind, fog), so apply it before or after applyWind.
 * Works with InstancedMesh. Tweak live via `material.userData.moss.value` (Vector4: amount, 0, upFacing, groundY).
 *
 * @param {THREE.Material} material Lambert / Standard / Phong material
 * @param {{
 *  color?: THREE.ColorRepresentation, moss colour (default 0x4f6b2c)
 *  amount?: number,   0..1 coverage (default 0.5)
 *  upFacing?: number, 0..1 how strictly moss prefers normals pointing up: the world normal Y where it starts (default 0.25)
 *  groundY?: number   world height of the ground, moss thins out above it (default 0)
 * }} [opts]
 * @returns {THREE.Material} the same material
 */
export function applyMoss(material, opts = {}) {
  const params = { value: new THREE.Vector4(opts.amount ?? 0.5, 0, opts.upFacing ?? 0.25, opts.groundY ?? 0) };
  const color = { value: new THREE.Color(opts.color ?? 0x4f6b2c) };
  material.userData.moss = params;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev.call(this, shader, renderer);
    shader.uniforms.uMoss = params;
    shader.uniforms.uMossColor = color;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vMossP;\nvarying vec3 vMossN;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
  {
    #ifdef USE_INSTANCING
      mat4 mossM = modelMatrix * instanceMatrix;
    #else
      mat4 mossM = modelMatrix;
    #endif
    vMossP = ( mossM * vec4( transformed, 1.0 ) ).xyz;
    vMossN = mat3( mossM ) * objectNormal;
  }`);
    const noise = shader.fragmentShader.includes('float atmoHash') ? '' : NOISE_GLSL;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec3 vMossP;\nvarying vec3 vMossN;\nuniform vec4 uMoss;\nuniform vec3 uMossColor;\n${noise}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${MOSS_FRAG}`);
  };
  material.customProgramCacheKey = function customProgramCacheKey() {
    return `${prevKey.call(this)}|moss`;
  };
  material.needsUpdate = true;
  return material;
}
