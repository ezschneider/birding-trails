import * as THREE from 'three';
import '../shaders/shared.js';
import { NOISE_GLSL } from '../shaders/noise.js';

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying float vSeed;
varying vec3 vAxisO;
varying vec3 vAxisD;
varying float vRadius;
varying vec3 vN;
varying float vVert;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec3 pos = position;
  pos.x *= mix( 1.0, 1.25, uv.y ); // beam widens toward the canopy
  vec4 wp = modelMatrix * vec4( pos, 1.0 );
  vWorld = wp.xyz;
  vAxisO = modelMatrix[ 3 ].xyz;
  vAxisD = normalize( modelMatrix[ 1 ].xyz );
  vRadius = 1.0;
  vN = normalize( modelMatrix[ 2 ].xyz );
  // how vertical the beam axis appears on screen (1 = upright, 0 = lying horizontally)
  vec3 axisView = mat3( viewMatrix ) * vAxisD;
  vVert = abs( axisView.y ) / max( length( axisView.xy ), 1e-4 );
  vSeed = modelMatrix[ 3 ].x * 0.13 + modelMatrix[ 3 ].z * 0.17 + vN.x * 3.1 + vN.z * 1.7;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
uniform vec3 uSunDir;
uniform sampler2D uGroundMap;
uniform vec4 uGroundBounds; // minX, minZ, 1/width, 1/depth
varying vec2 vUv;
varying vec3 vWorld;
varying float vSeed;
varying vec3 vAxisO;
varying vec3 vAxisD;
varying float vRadius;
varying vec3 vN;
varying float vVert;
${NOISE_GLSL}
#include <fog_pars_fragment>
void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length( toCam );
  vec3 r = -toCam / dist;
  // Stacked axial billboards with a gaussian cross-section: no geometric edge is ever visible.
  float cx = vUv.x * 2.0 - 1.0;
  float chord = exp( -cx * cx * 3.4 ) * smoothstep( 1.0, 0.3, abs( cx ) ) * 0.9;
  // beams that would lie across the screen (near-horizontal projection) are never drawn
  chord *= smoothstep( 0.45, 0.8, vVert );
  // soft fade with distance, and for rays that leave the forest toward the sky (no sky streaks over ridges)
  chord *= 1.0 - smoothstep( 30.0, 85.0, dist );
  chord *= 1.0 - smoothstep( 0.0, 0.14, r.y ) * smoothstep( 18.0, 45.0, dist );
  // planes seen edge-on vanish
  chord *= smoothstep( 0.2, 0.75, abs( dot( vN, r ) ) );

  float along = vUv.y; // 0 ground .. 1 canopy
  float fadeV = smoothstep( 0.0, 0.3, along ) * smoothstep( 1.0, 0.45, along );
  // soft particles against the terrain: fade out within a few metres above the ground heightmap
  float groundY = texture2D( uGroundMap, ( vWorld.xz - uGroundBounds.xy ) * uGroundBounds.zw ).r;
  fadeV *= smoothstep( 0.0, 4.5, vWorld.y - groundY );
  float t = uTime * 0.04;
  float streaks = 0.6 + 0.55 * atmoNoise( vec2( vUv.x * 18.0 + vSeed, along * 1.6 - t * 3.0 ) )
                       * atmoNoise( vec2( vUv.x * 7.0 + vSeed * 2.0, along * 0.7 + t ) + 4.0 );
  float shimmer = 0.88 + 0.12 * sin( uTime * 0.6 + vSeed * 3.0 );
  float nearFade = smoothstep( 3.0, 16.0, dist );
  // forward scattering: stronger when looking toward the sun
  float fwd = 0.5 + 0.7 * pow( max( dot( r, uSunDir ), 0.0 ), 3.0 );
  float a = min( chord * fadeV * streaks * shimmer * nearFade * fwd * uIntensity, 0.35 );
  #ifdef USE_FOG
    a *= 1.0 - 0.75 * atmoFogAmount( vFogWorld );
  #endif
  gl_FragColor = vec4( uColor * a, a );
}`;

const GROUND_RES = 384;
const GROUND_MARGIN = 220; // metres around the clearings that a slanted shaft can reach

/** Half-float heightmap around the clearings; lets shafts fade softly where they meet the terrain. */
function buildGroundMap(spots, terrain) {
  let minX = 0, maxX = 1, minZ = 0, maxZ = 1;
  if (spots.length) {
    minX = Math.min(...spots.map((p) => p.x)) - GROUND_MARGIN;
    maxX = Math.max(...spots.map((p) => p.x)) + GROUND_MARGIN;
    minZ = Math.min(...spots.map((p) => p.z)) - GROUND_MARGIN;
    maxZ = Math.max(...spots.map((p) => p.z)) + GROUND_MARGIN;
  }
  const data = new Uint16Array(GROUND_RES * GROUND_RES);
  for (let j = 0; j < GROUND_RES; j++) {
    const z = minZ + ((j + 0.5) / GROUND_RES) * (maxZ - minZ);
    for (let i = 0; i < GROUND_RES; i++) {
      const x = minX + ((i + 0.5) / GROUND_RES) * (maxX - minX);
      data[j * GROUND_RES + i] = THREE.DataUtils.toHalfFloat(spots.length ? terrain.heightAt(x, z) : -1000);
    }
  }
  const tex = new THREE.DataTexture(data, GROUND_RES, GROUND_RES, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return { tex, bounds: new THREE.Vector4(minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ)) };
}

/**
 * Cheap volumetric-looking light shafts: open additive cones with soft noise streaks, aligned with the sun
 * and rooted at each clearing. No post-processing.
 * @param {{x:number,z:number,y:number,radius:number}[]} spots
 * @returns {{
 *  group: THREE.Group,
 *  setState: (s: object, sunDir: THREE.Vector3) => void,
 *  dispose: () => void
 * }}
 */
export function createLightShafts(spots, terrain) {
  const group = new THREE.Group();
  group.name = 'light-shafts';
  const geo = new THREE.PlaneGeometry(2, 1);
  geo.translate(0, 0.5, 0); // base at the origin, top at +Y; width 2 = beam diameter
  const ground = buildGroundMap(spots, terrain);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color() },
      uIntensity: { value: 0.5 },
      uGroundMap: { value: ground.tex },
      uGroundBounds: { value: ground.bounds },
    }]),
  });
  let baseIntensity = 0.5;
  let fade = 1;
  /** @type {{mesh: THREE.Mesh, spot: object, scale: number}[]} */
  const shafts = [];
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const layers = [1, 0.62];
  const PLANES = 4; // billboards stacked around the axis
  for (const spot of spots) {
    for (let l = 0; l < layers.length; l++) for (let k = 0; k < PLANES; k++) {
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(spot.x, spot.y - 0.5, spot.z);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.name = `shaft-${shafts.length}`;
      group.add(mesh);
      shafts.push({ mesh, radius: spot.radius * layers[l], spin: new THREE.Quaternion().setFromAxisAngle(up, ((k + l * 0.5) / PLANES) * Math.PI) });
    }
  }
  return {
    group,
    /** Topo mode: scales the beams by f (0..1). */
    setFade(f) { fade = f; material.uniforms.uIntensity.value = baseIntensity * fade; group.visible = f > 0.002; },
    setState(s, sunDir) {
      material.uniforms.uColor.value.set(s.shafts.color);
      baseIntensity = s.shafts.intensity * (shafts.length ? 1 : 0);
      material.uniforms.uIntensity.value = baseIntensity * fade;
      // Beams come down from the canopy at a steep angle: the sun azimuth leans them, but never more than `tilt` degrees off vertical.
      const tilt = THREE.MathUtils.degToRad(Math.min(70, Math.max(0, s.shafts.tilt ?? 28)));
      const hl = Math.hypot(sunDir.x, sunDir.z) || 1;
      axis.set((sunDir.x / hl) * Math.sin(tilt), Math.cos(tilt), (sunDir.z / hl) * Math.sin(tilt));
      const len = s.shafts.height / Math.cos(tilt);
      for (let i = 0; i < shafts.length; i++) {
        const sh = shafts[i];
        sh.mesh.quaternion.setFromUnitVectors(up, axis).multiply(sh.spin);
        sh.mesh.scale.set(sh.radius, len, 1);
      }
    },
    dispose() {
      geo.dispose();
      ground.tex.dispose();
      material.dispose();
    },
  };
}
