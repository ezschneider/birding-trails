import * as THREE from 'three';
import { FOG_CHUNKS } from './fog.js';

/** Max clearings (light-shaft spots) the shaders can handle. */
export const MAX_SPOTS = 8;

/**
 * Uniforms shared by every material in the scene. The atmosphere system writes them; shaders read them.
 * Colours marked "linear" are in three's working space, "display" colours are already sRGB values.
 */
export const shaderUniforms = {
  uTime: { value: 0 },
  uFogH: { value: new THREE.Vector4(0.012, 0.05, 0, 0.002) },
  uFogSun: { value: new THREE.Vector4(0, 1, 0, 0.5) },
  uFogSunColor: { value: new THREE.Color(1, 0.9, 0.7) }, // display
  uGrade: { value: new THREE.Vector4(1, 1, 0, 0) },
  uGradeTint: { value: new THREE.Vector3(1, 1, 1) },
  uGradeLift: { value: new THREE.Vector3(0, 0, 0) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, // towards the sun
  uSunColor: { value: new THREE.Color(1, 0.9, 0.7) }, // linear
  uSkyTop: { value: new THREE.Color(0.2, 0.4, 0.7) }, // linear
  uSkyHorizon: { value: new THREE.Color(0.7, 0.8, 0.8) }, // linear
  uWind: { value: new THREE.Vector4(1, 0, 0.6, 0.4) }, // dir.x, dir.z, speed, gust
  uSpots: { value: Array.from({ length: MAX_SPOTS }, () => new THREE.Vector4()) }, // x, z, radius, groundY
  uSpotCount: { value: 0 },
  uCanopy: { value: new THREE.Vector4(0.35, 0.12, 0.01, 0.5) }, // shade strength, scale, drift speed, pool boost
};

let installed = false;

/** Patches three's shader chunks and hooks every material to receive the shared uniforms. Idempotent. */
export function installShaderChunks() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = FOG_CHUNKS.fog_pars_vertex;
  C.fog_vertex = FOG_CHUNKS.fog_vertex;
  C.fog_pars_fragment = FOG_CHUNKS.fog_pars_fragment;
  C.fog_fragment = FOG_CHUNKS.fog_fragment;
  C.tonemapping_pars_fragment += FOG_CHUNKS.tonemapping_pars_fragment_extra;
  C.tonemapping_fragment = FOG_CHUNKS.tonemapping_fragment;

  // Every material gets the shared uniforms when its program compiles. Materials that set their own
  // onBeforeCompile must chain to the previous one (applyWind and applyGroundSurface do).
  THREE.Material.prototype.onBeforeCompile = function onBeforeCompile(shader) {
    const u = shader.uniforms;
    for (const k in shaderUniforms) if (!(k in u)) u[k] = shaderUniforms[k];
  };
}

installShaderChunks();
