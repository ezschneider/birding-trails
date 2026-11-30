import * as THREE from 'three';
import '../shaders/shared.js';
import { NOISE_GLSL } from '../shaders/noise.js';

const MAX_RIDGES = 3;

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform float uTopoMix;  // topo mode: the sky fades to flat paper
uniform vec3 uTopoPaper;
uniform vec3 uGlowColor;
uniform vec4 uGlow;            // x intensity, y size
uniform vec3 uSunDir;
uniform vec4 uRidgeA[ ${MAX_RIDGES} ]; // height (dir.y), amplitude, frequency, seed
uniform vec3 uRidgeC[ ${MAX_RIDGES} ];
varying vec3 vDir;
${NOISE_GLSL}
void main() {
  vec3 dir = normalize( vDir );
  float h = dir.y;
  vec3 col = mix( uHorizon, uMid, smoothstep( 0.0, 0.18, h ) );
  col = mix( col, uTop, smoothstep( 0.1, 0.8, h ) );
  col = mix( col, uGround, smoothstep( 0.0, -0.12, h ) );

  // sun: wide warm haze, tighter glow, small bright core
  float s = max( dot( dir, uSunDir ), 0.0 );
  float size = max( uGlow.y, 0.05 );
  float glow = pow( s, 16.0 / size ) * 0.3 + pow( s, 70.0 / size ) * 0.4 + pow( s, 500.0 / size ) * 0.1;
  float band = exp( -abs( h ) * 5.0 ) * pow( s, 5.0 );
  col += uGlowColor * ( glow + band * 0.35 ) * uGlow.x;

  // distant ridge silhouettes (hazy layers, far to near)
  float az = atan( dir.z, dir.x );
  for ( int i = 0; i < ${MAX_RIDGES}; i++ ) {
    vec4 r = uRidgeA[ i ];
    if ( r.y <= 0.0 ) continue;
    vec2 circ = vec2( cos( az ), sin( az ) );
    float ridge = r.x + r.y * ( 0.65 * atmoNoise( circ * r.z + r.w ) + 0.35 * atmoNoise( circ * r.z * 3.1 + r.w * 2.0 ) );
    float m = 1.0 - smoothstep( ridge - 0.006, ridge + 0.006, h );
    m *= smoothstep( -0.3, 0.0, h );
    vec3 rc = mix( uRidgeC[ i ], uHorizon, smoothstep( ridge, ridge - 0.08, h ) * 0.85 );
    col = mix( col, rc, m );
  }
  gl_FragColor = vec4( col, 1.0 );
  #include <colorspace_fragment>
  gl_FragColor.rgb = mix( gl_FragColor.rgb, uTopoPaper, min( 1.0, uTopoMix * 2.5 ) );
}`;

/**
 * Gradient sky dome with sun glow and optional distant ridge silhouettes. Outputs display colour
 * directly (no tone mapping) so its horizon matches the fog colour exactly.
 * @param {THREE.Scene} scene
 * @returns {{
 *  update: (camera: THREE.Camera) => void,
 *  setState: (s: object, sunDir: THREE.Vector3) => void,
 *  dispose: () => void
 * }}
 */
export function createSkyDome(scene) {
  const ridgeA = Array.from({ length: MAX_RIDGES }, () => new THREE.Vector4());
  const ridgeC = Array.from({ length: MAX_RIDGES }, () => new THREE.Color());
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uMid: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uGlowColor: { value: new THREE.Color() },
    uGlow: { value: new THREE.Vector4(1, 1, 0, 0) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uRidgeA: { value: ridgeA },
    uRidgeC: { value: ridgeC },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 20), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  dome.name = 'sky';
  scene.add(dome);

  return {
    update(camera) { dome.position.copy(camera.position); },
    setState(s, sunDir) {
      const k = s.sky;
      uniforms.uTop.value.set(k.top);
      uniforms.uMid.value.set(k.mid);
      uniforms.uHorizon.value.set(k.horizon);
      uniforms.uGround.value.set(k.ground);
      uniforms.uGlowColor.value.set(k.sunGlow.color);
      uniforms.uGlow.value.set(k.sunGlow.intensity, k.sunGlow.size, 0, 0);
      uniforms.uSunDir.value.copy(sunDir);
      for (let i = 0; i < MAX_RIDGES; i++) {
        const r = k.ridges[i];
        if (r) { ridgeA[i].set(r.height, r.amplitude, r.frequency, r.seed ?? i * 7.3); ridgeC[i].set(r.color); } else ridgeA[i].set(0, 0, 0, 0);
      }
    },
    dispose() {
      scene.remove(dome);
      dome.geometry.dispose();
      mat.dispose();
    },
  };
}
