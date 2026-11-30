import * as THREE from 'three';
import '../shaders/shared.js';
import { mulberry32 } from '../util/rng.js';

const VERT = /* glsl */ `
attribute vec4 aRand;   // x size factor, y phase, z speed factor, w twinkle rate
attribute float aSpot;  // -1 = camera-following cloud, >= 0 = index of the clearing beam it lives in
uniform float uTime;
uniform vec4 uWind;
uniform vec3 uSunDir;
uniform vec4 uSpots[ 8 ];
uniform float uSpotCount;
uniform float uSize;     // metres
uniform float uScale;    // px per metre at unit depth
uniform float uBeamBoost;
uniform float uHeight;   // beam height (vertical metres)
varying float vAlpha;
varying vec3 vFogWorld;

const float CLOUD = 36.0;     // cloud edge length (m)
const float CLOUD_H = 14.0;

void main() {
  vec3 wp;
  float lit = 0.0;
  float edge = 1.0;
  vec3 seed = position;
  vec3 drift = vec3( uWind.x * 0.25 + 0.12 * sin( uTime * 0.31 * aRand.z + aRand.y * 6.28 ),
                     -0.02 * aRand.x + 0.05 * sin( uTime * 0.23 * aRand.z + aRand.y * 11.0 ),
                     uWind.y * 0.25 + 0.12 * cos( uTime * 0.27 * aRand.z + aRand.y * 9.0 ) );
  if ( aSpot < 0.0 ) {
    vec3 span = vec3( CLOUD, CLOUD_H, CLOUD );
    vec3 centre = vec3( cameraPosition.x, cameraPosition.y + CLOUD_H * 0.2, cameraPosition.z );
    vec3 q = mod( seed * span + drift * uTime * aRand.z - centre, span ) - span * 0.5;
    wp = centre + q;
    vec3 f = abs( q ) / ( span * 0.5 );
    edge = ( 1.0 - smoothstep( 0.7, 1.0, f.x ) ) * ( 1.0 - smoothstep( 0.7, 1.0, f.y ) ) * ( 1.0 - smoothstep( 0.7, 1.0, f.z ) );
    // a few cloud motes are caught by the beams
    for ( int i = 0; i < 8; i++ ) {
      if ( float( i ) >= uSpotCount ) break;
      vec4 sp = uSpots[ i ];
      float hv = wp.y - sp.w;
      vec2 axis = sp.xy + uSunDir.xz / max( uSunDir.y, 0.2 ) * hv;
      float beam = 1.0 - smoothstep( sp.z * 0.5, sp.z * 1.1, distance( wp.xz, axis ) );
      lit = max( lit, beam * smoothstep( -1.0, 2.0, hv ) * smoothstep( uHeight, uHeight * 0.6, hv ) );
    }
    lit *= 0.7;
  } else {
    int idx = int( aSpot + 0.5 );
    vec4 sp = uSpots[ idx ];
    float hv = mod( seed.y * uHeight + uTime * ( 0.05 + 0.06 * aRand.z ) * ( 0.4 + aRand.x ), uHeight );
    float r = sp.z * 1.05 * sqrt( seed.x );
    float ang = seed.z * 6.2831 + uTime * 0.08 * ( aRand.z - 1.0 ) + sin( uTime * 0.2 + aRand.y * 8.0 ) * 0.5;
    vec2 axis = sp.xy + uSunDir.xz / max( uSunDir.y, 0.2 ) * hv;
    wp = vec3( axis.x + cos( ang ) * r + drift.x * 2.0, sp.w + hv + 0.3, axis.y + sin( ang ) * r + drift.z * 2.0 );
    float radial = 1.0 - smoothstep( 0.55, 1.0, sqrt( seed.x ) );
    lit = radial * smoothstep( 0.0, 3.0, hv ) * smoothstep( uHeight, uHeight * 0.75, hv );
    edge = 1.0;
  }
  float tw = 0.65 + 0.35 * sin( uTime * ( 0.8 + aRand.w * 2.5 ) + aRand.y * 30.0 );
  vAlpha = min( edge * tw * ( 0.02 + lit * uBeamBoost ), 0.2 );
  vFogWorld = wp;
  vec4 mv = viewMatrix * vec4( wp, 1.0 );
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp( uSize * ( 0.6 + aRand.x ) * uScale / max( -mv.z, 0.5 ), 1.0, 3.0 );
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
#include <fog_pars_fragment>
void main() {
  float d = length( gl_PointCoord - 0.5 );
  float a = smoothstep( 0.5, 0.05, d ) * vAlpha;
  #ifdef USE_FOG
    a *= 1.0 - 0.85 * atmoFogAmount( vFogWorld );
  #endif
  if ( a < 0.003 ) discard;
  gl_FragColor = vec4( uColor * a, a );
}`;

const COUNTS = { high: 1, medium: 0.6, low: 0.3 };

/**
 * Dust / spores: instanced points animated entirely in the vertex shader. Half form a camera-following
 * cloud (wraps around the viewer), half live inside the light beams of each clearing, and glow when lit.
 * @param {{x:number,z:number,y:number,radius:number}[]} spots
 * @param {'high'|'medium'|'low'} quality
 * @param {number} cloudCount cloud particles at 'high' quality
 * @returns {{
 *  points: THREE.Points,
 *  setState: (s: object) => void,
 *  update: (camera: THREE.PerspectiveCamera, drawingHeight: number) => void,
 *  dispose: () => void
 * }}
 */
export function createParticles(spots, quality, cloudCount) {
  const q = COUNTS[quality] ?? 1;
  const nCloud = Math.round(cloudCount * q);
  const perSpot = Math.round(cloudCount * 0.45 * q);
  const n = nCloud + perSpot * spots.length;
  const rng = mulberry32(4242);
  const pos = new Float32Array(n * 3);
  const rand = new Float32Array(n * 4);
  const spot = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rng(); pos[i * 3 + 1] = rng(); pos[i * 3 + 2] = rng();
    rand[i * 4] = rng(); rand[i * 4 + 1] = rng(); rand[i * 4 + 2] = 0.5 + rng(); rand[i * 4 + 3] = rng();
    spot[i] = i < nCloud ? -1 : Math.floor((i - nCloud) / Math.max(1, perSpot));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
  geo.setAttribute('aSpot', new THREE.BufferAttribute(spot, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color() },
      uSize: { value: 0.06 },
      uScale: { value: 600 },
      uBeamBoost: { value: 1 },
      uHeight: { value: 30 },
    }]),
  });
  let fade = 1;
  const baseColor = new THREE.Color();
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  points.name = 'particles';
  return {
    points,
    /** Topo mode: scales the (additive) particles by f (0..1). */
    setFade(f) { fade = f; material.uniforms.uColor.value.copy(baseColor).multiplyScalar(fade); points.visible = f > 0.002; },
    setState(s) {
      baseColor.set(s.particles.color);
      material.uniforms.uColor.value.copy(baseColor).multiplyScalar(fade);
      material.uniforms.uSize.value = s.particles.size;
      material.uniforms.uBeamBoost.value = 0.6 * s.particles.intensity;
      material.uniforms.uHeight.value = s.shafts.height;
    },
    update(camera, drawingHeight) {
      // px per metre at unit depth for a perspective camera
      material.uniforms.uScale.value = drawingHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5));
    },
    dispose() { geo.dispose(); material.dispose(); },
  };
}
