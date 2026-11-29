import * as THREE from 'three';
import './shared.js';
import { NOISE_GLSL } from './noise.js';

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform float uOpacity;
uniform float uFlow;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
varying vec2 vUv;
varying vec3 vWorld;
${NOISE_GLSL}
#include <fog_pars_fragment>

// Height of the ripple field in stream space (x across, y along, scrolling downstream).
float rippleHeight( vec2 p ) {
  float h = atmoNoise( p * vec2( 5.0, 2.2 ) + vec2( 0.0, -uTime * uFlow ) );
  h += 0.5 * atmoNoise( p * vec2( 11.0, 5.0 ) + vec2( 3.0, -uTime * uFlow * 1.7 ) );
  return h;
}

void main() {
  vec2 p = vec2( vUv.x, vUv.y * 0.35 );
  float e = 0.02;
  float h0 = rippleHeight( p );
  float hx = rippleHeight( p + vec2( e, 0.0 ) );
  float hy = rippleHeight( p + vec2( 0.0, e ) );
  vec3 n = normalize( vec3( ( h0 - hx ) * 1.4, 1.0, ( h0 - hy ) * 1.4 ) );
  vec3 v = normalize( cameraPosition - vWorld );

  float centre = smoothstep( 0.0, 0.3, vUv.x ) * smoothstep( 1.0, 0.7, vUv.x );
  vec3 body = mix( uShallow, uColor, centre );
  float fres = pow( 1.0 - clamp( dot( n, v ), 0.0, 1.0 ), 3.0 );
  vec3 sky = 0.55 * mix( uSkyHorizon, uSkyTop, clamp( reflect( -v, n ).y * 1.5, 0.0, 1.0 ) );
  vec3 col = mix( body, sky, clamp( 0.05 + fres * 0.4, 0.0, 0.32 ) );

  // sun glints on the moving ripples
  vec3 hv = normalize( v + uSunDir );
  float spec = pow( max( dot( n, hv ), 0.0 ), 140.0 );
  col += uSunColor * min( spec, 1.0 ) * 0.45;

  // bright streaks and foam along the banks and over the ripple crests
  float streak = smoothstep( 0.85, 1.3, h0 ) * 0.18;
  float bank = 1.0 - smoothstep( 0.0, 0.16, min( vUv.x, 1.0 - vUv.x ) );
  float foam = bank * smoothstep( 0.35, 0.75, atmoNoise( vec2( vUv.x * 14.0, vUv.y * 0.9 - uTime * uFlow * 0.5 ) ) );
  col = mix( col, uFoam, clamp( streak + foam * 0.45, 0.0, 0.5 ) );
  col = min( col, vec3( 0.75 ) ); // never let water clip to white

  float alpha = uOpacity * mix( 0.5, 1.0, smoothstep( 0.0, 0.22, min( vUv.x, 1.0 - vUv.x ) ) );
  gl_FragColor = vec4( col, clamp( alpha + fres * 0.2, 0.0, 1.0 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Flowing stream/lagoon water: ripple normals scrolling downstream (uv.y runs downstream), sky fresnel
 * reflection, sun glints, bank foam, height fog. Replaces the terrain kit default; pass it as `material`
 * to createStream / createLagoon. Advance with `material.uniforms.uTime.value` (water.update does).
 * @param {{color?: number, shallow?: number, foam?: number, opacity?: number, flow?: number}} [o]
 * @returns {THREE.ShaderMaterial}
 */
export function createFlowingWaterMaterial(o = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(o.color ?? 0x1a3a30) },
      uShallow: { value: new THREE.Color(o.shallow ?? 0x4a6a55) },
      uFoam: { value: new THREE.Color(o.foam ?? 0xb9cdbf) },
      uOpacity: { value: o.opacity ?? 0.88 },
      uFlow: { value: o.flow ?? 0.9 },
    }]),
  });
}
