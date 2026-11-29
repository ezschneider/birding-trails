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
uniform vec3 uBed;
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

  // r: 0 at the centreline, ~0.85 at the waterline (ribbon is wider than the carved channel), 1 at the ribbon edge
  float r = abs( vUv.x * 2.0 - 1.0 );
  float shallow = smoothstep( 0.2, 0.8, r );
  vec3 body = mix( uColor, uShallow, shallow * 0.8 );
  float fres = pow( 1.0 - clamp( dot( n, v ), 0.0, 1.0 ), 3.0 );
  // canopy-tinted sky, muted: the stream sits under trees so the reflection stays dark and green
  vec3 sky = 0.38 * mix( uSkyHorizon, uSkyTop, clamp( reflect( -v, n ).y * 1.5, 0.0, 1.0 ) ) * vec3( 0.8, 0.95, 0.85 );
  vec3 col = mix( body, sky, clamp( 0.03 + fres * 0.3, 0.0, 0.2 ) );
  // the bed shows through in the shallows
  col = mix( col, uBed * ( 0.8 + 0.35 * h0 ), shallow * 0.55 + 0.2 );

  // sun glints on the moving ripples
  vec3 hv = normalize( v + uSunDir );
  float spec = pow( max( dot( n, hv ), 0.0 ), 140.0 );
  col += uSunColor * min( spec, 1.0 ) * 0.18;

  // flow ripples: crests streaming downstream
  col = mix( col, uFoam, smoothstep( 0.9, 1.35, h0 ) * 0.1 );
  // shoreline foam
  float shoreLine = smoothstep( 0.55, 0.8, r ) * ( 1.0 - smoothstep( 0.8, 0.95, r ) );
  float foamN = smoothstep( 0.4, 0.8, atmoNoise( vec2( vUv.x * 16.0, vUv.y * 1.1 - uTime * uFlow * 0.5 ) ) );
  col = mix( col, uFoam, clamp( shoreLine * ( 0.05 + 0.3 * foamN ), 0.0, 0.3 ) );
  col = min( col, vec3( 0.5 ) ); // never let water clip to white

  // opaque in the deep middle, translucent in the shallows, fully faded before the ribbon edge
  float alpha = uOpacity * mix( 1.0, 0.35, shallow ) * ( 1.0 - smoothstep( 0.55, 0.93, r ) * 0.9 );
  alpha *= 1.0 - smoothstep( 0.9, 1.0, r );
  gl_FragColor = vec4( col, clamp( alpha + fres * 0.1 * ( 1.0 - shallow ), 0.0, 1.0 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/**
 * Flowing stream/lagoon water: ripple normals scrolling downstream (uv.y runs downstream), sky fresnel
 * reflection, sun glints, bank foam, height fog. Replaces the terrain kit default; pass it as `material`
 * to createStream / createLagoon. Advance with `material.uniforms.uTime.value` (water.update does).
 * @param {{color?: number, shallow?: number, foam?: number, bed?: number, opacity?: number, flow?: number}} [o]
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
      uColor: { value: new THREE.Color(o.color ?? 0x232d1c) },
      uShallow: { value: new THREE.Color(o.shallow ?? 0x4a3f26) },
      uFoam: { value: new THREE.Color(o.foam ?? 0x98a28c) },
      uBed: { value: new THREE.Color(o.bed ?? 0x2e251a) },
      uOpacity: { value: o.opacity ?? 0.8 },
      uFlow: { value: o.flow ?? 0.9 },
    }]),
  });
}
