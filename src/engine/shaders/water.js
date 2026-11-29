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
  // tea-brown body: darker amber in the middle, lighter amber over the shallows
  vec3 body = mix( uColor, uShallow, shallow * 0.85 );
  body *= 0.9 + 0.25 * h0;
  float ndv = clamp( dot( n, v ), 0.0, 1.0 );
  float fres = pow( 1.0 - ndv, 3.0 );
  // fake environment: bright green-gold canopy near the horizon, pale sky above, warmed by the sun colour
  vec3 rd = reflect( -v, n );
  vec3 env = mix( uSkyHorizon, uSkyTop, clamp( rd.y * 1.3, 0.0, 1.0 ) );
  env = mix( env * vec3( 0.8, 0.82, 0.5 ), uSunColor * vec3( 0.9, 0.8, 0.4 ), 0.3 ) * 0.6;
  // base reflectance plus Fresnel: the grazing view along the trail turns the surface bright
  float refl = clamp( 0.05 + fres * 0.5, 0.0, 0.45 );
  vec3 col = mix( body, env, refl * ( 1.0 - 0.5 * shallow ) );
  // the bed shows through in the shallows
  col = mix( col, uBed * ( 0.9 + 0.35 * h0 ), shallow * 0.4 + 0.1 );

  // sun glints on the moving ripples: broad sheen plus sparkling flecks where the light breaks through the canopy
  vec3 hv = normalize( v + uSunDir );
  float ndh = max( dot( n, hv ), 0.0 );
  col += uSunColor * ( pow( ndh, 60.0 ) * 0.25 + pow( ndh, 400.0 ) * 1.6 );
  float spark = smoothstep( 0.82, 0.96, atmoNoise( vWorld.xz * 5.5 + vec2( 0.0, -uTime * 0.6 ) ) * 0.6 + h0 * 0.4 );
  col += uSunColor * vec3( 1.0, 0.85, 0.55 ) * spark * 0.5;

  // flow ripples: crests streaming downstream
  col = mix( col, uFoam, smoothstep( 0.9, 1.35, h0 ) * 0.12 );
  // lighter wet rim along the waterline
  float shoreLine = smoothstep( 0.55, 0.8, r ) * ( 1.0 - smoothstep( 0.8, 0.95, r ) );
  float foamN = smoothstep( 0.4, 0.8, atmoNoise( vec2( vUv.x * 16.0, vUv.y * 1.1 - uTime * uFlow * 0.5 ) ) );
  col = mix( col, uFoam, clamp( shoreLine * ( 0.12 + 0.35 * foamN ), 0.0, 0.45 ) );
  col = min( col, vec3( 0.85 ) );

  // opaque in the deep middle, translucent in the shallows, fully faded before the ribbon edge
  float alpha = uOpacity * mix( 1.0, 0.5, shallow ) * ( 1.0 - smoothstep( 0.6, 0.95, r ) * 0.85 );
  alpha *= 1.0 - smoothstep( 0.9, 1.0, r );
  gl_FragColor = vec4( col, clamp( alpha + fres * 0.2 * ( 1.0 - shallow ), 0.0, 1.0 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // water keeps more of its colour under fog so it does not wash out to a grey band
  #ifdef USE_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, atmoFogColor( vFogWorld ), atmoFogAmount( vFogWorld ) * 0.55 );
  #endif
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
      uColor: { value: new THREE.Color(o.color ?? 0x3a2a12) },
      uShallow: { value: new THREE.Color(o.shallow ?? 0x7d5a26) },
      uFoam: { value: new THREE.Color(o.foam ?? 0x9c8450) },
      uBed: { value: new THREE.Color(o.bed ?? 0x5a4222) },
      uOpacity: { value: o.opacity ?? 0.92 },
      uFlow: { value: o.flow ?? 0.9 },
    }]),
  });
}
