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
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorld = wp.xyz;
  vAxisO = modelMatrix[ 3 ].xyz;
  vAxisD = normalize( modelMatrix[ 1 ].xyz );
  vRadius = length( modelMatrix[ 0 ].xyz ) * mix( 1.0, 1.25, uv.y );
  vSeed = modelMatrix[ 3 ].x * 0.13 + modelMatrix[ 3 ].z * 0.17;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uTime;
uniform vec3 uSunDir;
varying vec2 vUv;
varying vec3 vWorld;
varying float vSeed;
varying vec3 vAxisO;
varying vec3 vAxisD;
varying float vRadius;
${NOISE_GLSL}
#include <fog_pars_fragment>
void main() {
  vec3 toCam = cameraPosition - vWorld;
  float dist = length( toCam );
  vec3 r = -toCam / dist;
  // Chord of the view ray through the cone (analytic volume thickness): soft edges from any angle,
  // glowing when looking along the beam.
  vec3 w = cross( r, vAxisD );
  float sinT = max( length( w ), 0.12 );
  float d = abs( dot( vWorld - vAxisO, w ) ) / sinT;
  float prof = sqrt( max( 1.0 - ( d * d ) / ( vRadius * vRadius ), 0.0 ) );
  float chord = pow( prof, 1.4 ) * min( 1.0 / sinT, 1.7 ) * 0.5;

  float along = vUv.y; // 0 ground .. 1 canopy
  float fadeV = smoothstep( 0.0, 0.12, along ) * smoothstep( 1.0, 0.55, along );
  float t = uTime * 0.04;
  float streaks = 0.35 + 0.9 * atmoNoise( vec2( vUv.x * 18.0 + vSeed, along * 1.6 - t * 3.0 ) )
                       * atmoNoise( vec2( vUv.x * 7.0 + vSeed * 2.0, along * 0.7 + t ) + 4.0 );
  float shimmer = 0.88 + 0.12 * sin( uTime * 0.6 + vSeed * 3.0 );
  float nearFade = smoothstep( 2.0, 9.0, dist );
  // forward scattering: stronger when looking toward the sun
  float fwd = 0.55 + 1.6 * pow( max( dot( r, uSunDir ), 0.0 ), 3.0 );
  float a = chord * fadeV * streaks * shimmer * nearFade * fwd * uIntensity;
  #ifdef USE_FOG
    a *= 1.0 - 0.75 * atmoFogAmount( vFogWorld );
  #endif
  gl_FragColor = vec4( uColor * a, a );
}`;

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
export function createLightShafts(spots) {
  const group = new THREE.Group();
  group.name = 'light-shafts';
  const geo = new THREE.CylinderGeometry(1.25, 1, 1, 24, 1, true);
  geo.translate(0, 0.5, 0); // base at the origin, top at +Y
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
    }]),
  });
  /** @type {{mesh: THREE.Mesh, spot: object, scale: number}[]} */
  const shafts = [];
  const layers = [1, 0.62];
  for (const spot of spots) {
    for (let l = 0; l < layers.length; l++) {
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(spot.x, spot.y - 0.5, spot.z);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.name = `shaft-${shafts.length}`;
      group.add(mesh);
      shafts.push({ mesh, radius: spot.radius * layers[l] });
    }
  }
  const up = new THREE.Vector3(0, 1, 0);
  return {
    group,
    setState(s, sunDir) {
      material.uniforms.uColor.value.set(s.shafts.color);
      material.uniforms.uIntensity.value = s.shafts.intensity * (shafts.length ? 1 : 0);
      const sinEl = Math.max(0.2, sunDir.y);
      const len = s.shafts.height / sinEl;
      for (let i = 0; i < shafts.length; i++) {
        const sh = shafts[i];
        sh.mesh.quaternion.setFromUnitVectors(up, sunDir);
        sh.mesh.scale.set(sh.radius, len, sh.radius);
      }
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
