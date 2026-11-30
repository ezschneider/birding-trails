import * as THREE from 'three';
import './shared.js';
import { NOISE_GLSL } from './noise.js';

const VERT = /* glsl */ `
attribute float aEnd; // 1 at the open ends of a stream ribbon, 0 inside (0 when absent): the map fades the ends into the paper
varying float vEnd;
varying vec2 vUv;
varying vec3 vWorld;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vEnd = aEnd;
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
varying float vEnd;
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
  // unlit: very dark tannin body, darker than every surrounding surface (no diffuse light, no ground flecks)
  vec3 body = mix( uColor, uShallow, shallow * 0.6 ) * ( 0.85 + 0.2 * h0 );
  float ndv = clamp( dot( n, v ), 0.0, 1.0 );
  // Schlick Fresnel, F0 ~0.03: bright and mirror-like at grazing angles, dark when looking straight down
  float fres = 0.03 + 0.97 * pow( 1.0 - ndv, 5.0 );
  // fake environment: the banks and trunks mirror dark green-brown near both edges; only the channel centre
  // shows the pale canopy-sky, tinted green-grey. Streaks stretched along the view mimic mirrored trunks, and the
  // ripple normals distort them so they shimmer.
  vec3 rd = reflect( -v, n );
  vec3 sky = mix( uSkyHorizon, uSkyTop, clamp( rd.y * 1.4, 0.0, 1.0 ) ) * vec3( 0.62, 0.78, 0.62 ) * 0.8;
  vec3 darkReflected = vec3( 0.045, 0.06, 0.03 );
  float edgeD = 1.0 - r / 0.85;
  float t = smoothstep( 0.0, 0.38, edgeD );
  float trunks = atmoNoise( vec2( vUv.x * 11.0 + ( n.x * 6.0 ), vUv.y * 0.22 - uTime * 0.02 + n.z * 2.0 ) );
  t *= 1.0 - 0.75 * smoothstep( 0.42, 0.7, trunks );
  vec3 refl = mix( darkReflected, sky, t );
  vec3 col = mix( body, refl, clamp( fres * 1.2, 0.0, 0.5 ) );

  // sharp sun glint on the moving ripples only (no sunfleck or shadow patterns on the water)
  vec3 hv = normalize( v + uSunDir );
  float ndh = max( dot( n, hv ), 0.0 );
  col += uSunColor * ( pow( ndh, 90.0 ) * 0.12 + pow( ndh, 500.0 ) * 1.2 ) * t;

  // thin foam streaks on the crests and along the waterline
  col = mix( col, uFoam, smoothstep( 1.0, 1.4, h0 ) * 0.1 );
  float shoreLine = smoothstep( 0.6, 0.82, r ) * ( 1.0 - smoothstep( 0.82, 0.95, r ) );
  float foamN = smoothstep( 0.45, 0.85, atmoNoise( vec2( vUv.x * 16.0, vUv.y * 1.1 - uTime * uFlow * 0.5 ) ) );
  col = mix( col, uFoam, clamp( shoreLine * 0.35 * foamN, 0.0, 0.3 ) );
  col = min( col, vec3( 0.9 ) );

  // opaque body (so the tan bank never shows through); antialiased fade only at the very edge
  float aa = fwidth( r ) * 1.5;
  float alpha = uOpacity * ( 1.0 - smoothstep( 0.9 - aa, 0.9 + aa + 0.04, r ) );
  gl_FragColor = vec4( col, clamp( alpha, 0.0, 1.0 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // water keeps more of its colour under fog so it does not wash out to a grey band
  #ifdef USE_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, atmoFogColor( vFogWorld ), atmoFogAmount( vFogWorld ) * 0.4 );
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
      uColor: { value: new THREE.Color(o.color ?? 0x1e1a10) },
      uShallow: { value: new THREE.Color(o.shallow ?? 0x2a2415) },
      uFoam: { value: new THREE.Color(o.foam ?? 0x6a6040) },
      uBed: { value: new THREE.Color(o.bed ?? 0x2a2415) },
      uOpacity: { value: o.opacity ?? 0.97 },
      uFlow: { value: o.flow ?? 0.9 },
    }]),
  });
}
