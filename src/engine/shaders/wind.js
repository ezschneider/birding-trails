import * as THREE from 'three';
import './shared.js';

const WEIGHT_EXPR = {
  height: 'pow( clamp( position.y / windP.w, 0.0, 1.0 ), 1.5 )',
  uv: 'uv.y',
  attribute: 'aWindWeight',
  none: '1.0',
};

/**
 * Adds vertex-shader wind sway to a material (zero JS cost per frame; driven by the shared uTime/uWind
 * uniforms the atmosphere system updates from the preset's `wind`). Works on any built-in material
 * (Lambert, Standard, Basic...) and on MeshDepthMaterial / MeshDistanceMaterial (assign it to
 * `mesh.customDepthMaterial` so shadows sway too). Safe with InstancedMesh (phase uses world position).
 * The sway offset is applied in the mesh's local XZ plane, so rotated instances sway in varied directions.
 *
 * @param {THREE.Material} material
 * @param {{
 *  strength?: number,   max horizontal displacement in metres at weight 1 (default 0.15)
 *  frequency?: number,  speed multiplier of the oscillation (default 1)
 *  flutter?: number,    0..1 fast small-scale leaf flutter (default 0.25)
 *  weight?: 'height'|'uv'|'attribute'|'none', how displacement grows over the mesh (default 'height'):
 *           height = local position.y / heightRange, uv = uv.y, attribute = float vertex attribute `aWindWeight`
 *  heightRange?: number metres of local height for full weight (default 2)
 * }} [opts]
 * @returns {THREE.Material} the same material. Tweak live via `material.userData.wind.value`
 *   (Vector4: strength, frequency, flutter, heightRange).
 */
export function applyWind(material, opts = {}) {
  const mode = opts.weight ?? 'height';
  if (!(mode in WEIGHT_EXPR)) throw new Error(`applyWind: unknown weight mode "${mode}"`);
  const params = { value: new THREE.Vector4(opts.strength ?? 0.15, opts.frequency ?? 1, opts.flutter ?? 0.25, opts.heightRange ?? 2) };
  material.userData.wind = params;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev.call(this, shader, renderer);
    shader.uniforms.uWindParams = params;
    const attr = mode === 'attribute' ? 'attribute float aWindWeight;\n' : '';
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `uniform vec4 uWindParams;\nuniform vec4 uWind;\nuniform float uTime;\n${attr}void main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${windGlsl(mode)}`);
  };
  material.customProgramCacheKey = function customProgramCacheKey() {
    return `${prevKey.call(this)}|wind:${mode}`;
  };
  material.needsUpdate = true;
  return material;
}

function windGlsl(mode) {
  return /* glsl */ `
  {
    vec4 windP = uWindParams;
    float windW = ${WEIGHT_EXPR[mode]};
    #ifdef USE_INSTANCING
      vec3 windWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
    #else
      vec3 windWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    #endif
    vec2 wdir = normalize( uWind.xy + 1e-4 );
    float phase = dot( windWorld.xz, vec2( 0.31, 0.23 ) );
    float t = uTime * windP.y;
    float sway = 0.6 * sin( t * 1.1 + phase ) + 0.4 * sin( t * 2.3 + phase * 1.7 );
    float gust = 0.5 + 0.5 * sin( dot( windWorld.xz, wdir ) * 0.07 - uTime * uWind.z * 0.6 );
    float amp = uWind.z * ( 0.55 + 0.45 * sway + uWind.w * gust );
    float flutter = sin( uTime * 7.0 * windP.y + windWorld.x * 3.1 + windWorld.y * 2.3 + windWorld.z * 2.7 );
    vec2 push = wdir * amp + vec2( -wdir.y, wdir.x ) * flutter * windP.z * uWind.z;
    transformed.xz += push * windP.x * windW;
    transformed.y -= length( push ) * windP.x * windW * 0.2;
  }
  `;
}
