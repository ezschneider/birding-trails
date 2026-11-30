import * as THREE from 'three';
import { FOG_CHUNKS } from './fog.js';

/** Max clearings (light-shaft spots) the shaders can handle. */
export const MAX_SPOTS = 8;

/** Sets a colour from a hex value WITHOUT colour-space conversion (the shaders compare it with display values). */
function displayColor(hex) {
  return new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);
}

/**
 * Topographic ("paper map") mode uniforms, shared by every material (see topo.js). Colours are display (sRGB) values.
 * uTopoLine = (thin contour px, index contour px, hillshade 0..0.08, trail dash px).
 */
export const topoUniforms = {
  uTopoMix: { value: 0 }, // 0 = normal look, 1 = full topo
  uContourStep: { value: 2 }, // metres between contour lines
  uTopoVignette: { value: new THREE.Vector4(0, 0, 0, 0) }, // x, z, radius x, radius z (m): contour lines fade out toward the ellipse edge; radius 0 = off
  uTopoTrail: { value: 0 }, // 1 = draw the trail as a dashed ink line in the shader
  uTopoLine: { value: new THREE.Vector4(0.9, 2.3, 0.06, 1.8) },
  uTopoPaper: { value: displayColor(0xf2eee4) },
  uTopoContour: { value: displayColor(0xb9b29f) },
  uTopoInk: { value: displayColor(0x16201a) },
  uTopoStream: { value: displayColor(0x3e7ca8) },
  uTopoSaira: { value: displayColor(0x1f8a86) },
  uTopoStations: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) }, // x, z, unused: photo station dots
  uTopoStationCount: { value: 0 },
  uTopoNear: { value: new THREE.Vector4(0, 0, 0, 0) }, // camera x, y, z, clear radius (m): foliage near the camera dissolves (map dive); radius 0 = off
};

/**
 * Uniforms shared by every material in the scene. The atmosphere system writes them; shaders read them.
 * Colours marked "linear" are in three's working space, "display" colours are already sRGB values.
 */
export const shaderUniforms = {
  uTime: { value: 0 },
  ...topoUniforms,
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
