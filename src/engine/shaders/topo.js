import * as THREE from 'three';
import { topoUniforms } from './shared.js';
import { buildTopoHeightMap, TOPO_DASH_PERIOD } from './terrain-surface.js';

export { topoUniforms };

/**
 * Topographic mode: the scene turns into a paper map. `topoUniforms.uTopoMix.value` blends 0 (normal look) to 1
 * (flat paper terrain with contour lines, flat stream blue, vegetation gone). Everything runs in the shaders; the
 * uniform objects are shared by every material through the shaderUniforms hook, so setting the value is enough.
 *
 * Tuning (all on `topoUniforms`): uContourStep (m between lines, default 2), uTopoVignette (x, z, rx, rz: lines fade out toward that ellipse, 0 = off), uTopoTrail (0/1 dashed ink trail line),
 * uTopoLine (thin px, index px, hillshade <= 0.08, trail px), uTopoPaper / uTopoContour / uTopoInk / uTopoStream
 * (display-space colours).
 */

const DASH_DUTY = 0.38; // dash phase threshold on 0.5 + 0.5 sin: lower = longer dashes

const TERRAIN_VERT_DECL = /* glsl */ `
varying vec3 vTopoP;
varying vec3 vTopoN;
`;

const TERRAIN_VERT = /* glsl */ `
  {
    vTopoP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    vTopoN = mat3( modelMatrix ) * objectNormal;
  }
`;

const TERRAIN_FRAG_DECL = /* glsl */ `
varying vec3 vTopoP;
varying vec3 vTopoN;
uniform float uContourStep;
uniform float uTopoTrail;
uniform vec4 uTopoVignette;
uniform vec4 uTopoLine;
uniform vec3 uTopoPaper;
uniform vec3 uTopoContour;
uniform vec3 uTopoInk;
uniform vec3 uTopoStream;
uniform vec3 uTopoSaira;
uniform vec3 uTopoStations[ 16 ];
uniform float uTopoStationCount;
#ifdef TOPO_SURFACE
uniform sampler2D uTopoMap;
uniform vec4 uTopoBounds;
uniform vec4 uTopoParams;
#endif
#ifdef TOPO_HEIGHT
uniform sampler2D uTopoH;
uniform vec3 uTopoHInfo; // texels per side, min height, height range
float topoHFetch( vec2 i ) {
  vec2 t = texture2D( uTopoH, ( clamp( i, vec2( 0.0 ), vec2( uTopoHInfo.x - 1.0 ) ) + 0.5 ) / uTopoHInfo.x ).rg * 255.0;
  return uTopoHInfo.y + ( t.x * 256.0 + t.y ) / 65535.0 * uTopoHInfo.z;
}
// smoothed (C1) bilinear height from the blurred height map: contours stay smooth where the mesh is coarse
float topoHeight( vec2 uv ) {
  vec2 p = uv * uTopoHInfo.x - 0.5;
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( topoHFetch( i ), topoHFetch( i + vec2( 1.0, 0.0 ) ), f.x ), mix( topoHFetch( i + vec2( 0.0, 1.0 ) ), topoHFetch( i + vec2( 1.0 ) ), f.x ), f.y );
}
#endif
float topoPn( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  vec2 a = fract( sin( vec2( dot( i, vec2( 127.1, 311.7 ) ), dot( i, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
  vec2 b = fract( sin( vec2( dot( i + vec2( 1.0, 0.0 ), vec2( 127.1, 311.7 ) ), dot( i + vec2( 1.0, 0.0 ), vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
  vec2 c = fract( sin( vec2( dot( i + vec2( 0.0, 1.0 ), vec2( 127.1, 311.7 ) ), dot( i + vec2( 0.0, 1.0 ), vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
  vec2 d = fract( sin( vec2( dot( i + vec2( 1.0 ), vec2( 127.1, 311.7 ) ), dot( i + vec2( 1.0 ), vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
  return mix( mix( a.x, b.x, f.x ), mix( c.x, d.x, f.x ), f.y );
}
// printed-paper tooth: fine grain, two crossing fibre directions and a slow mottling, in screen pixels (the card is paper)
float topoPaperTex( vec2 fc ) {
  float grain = topoPn( fc * 0.8 ) - 0.5;
  float fibA = topoPn( mat2( 0.94, -0.34, 0.34, 0.94 ) * fc * vec2( 0.035, 0.55 ) ) - 0.5;
  float fibB = topoPn( mat2( 0.34, 0.94, -0.94, 0.34 ) * fc * vec2( 0.04, 0.5 ) + 9.0 ) - 0.5;
  float mott = topoPn( fc * 0.006 + 3.0 ) - 0.5;
  return grain * 0.016 + ( fibA + fibB ) * 0.02 + mott * 0.014;
}

// anti-aliased line coverage: h is the contour coordinate (lines at integers), widthPx the constant screen width
float topoLine( float h, float widthPx, float fadeLo, float fadeHi ) {
  float fw = max( fwidth( h ), 1e-5 );
  float dpx = abs( fract( h - 0.5 ) - 0.5 ) / fw;
  float cover = clamp( widthPx * 0.5 + 0.5 - dpx, 0.0, 1.0 );
  return cover * ( 1.0 - smoothstep( fadeLo, fadeHi, fw ) ); // lines closer than a few px dissolve instead of aliasing
}
`;

// Runs after colorspace_fragment: gl_FragColor.rgb is the lit, tone-mapped display colour (fog still to come, and
// atmoFogAmount is already scaled by 1 - uTopoMix). Stages, by uTopoMix:
//   1.0        paper + contours + dashed ink trail + station dots + stream blue (the topo.webp look)
//   1.0 - 0.7  hand-tinted washes bloom on the paper: green on the forest, ochre on the trail, blue on the stream
//   0.6 - 0.0  the washes deepen into the real lit terrain while contours and ink fade out
const TERRAIN_FRAG = /* glsl */ `
  if ( uTopoMix > 0.0 ) {
    float m = uTopoMix;
    vec3 lit = gl_FragColor.rgb;
    vec2 wxz = vTopoP.xz;
    float kpx = uTopoLine.w / 3.0; // image pixel scale (dot sizes follow the line widths)

    float vg = 1.0; // edge vignette: lines and hillshade fade out toward uTopoVignette's ellipse
    if ( uTopoVignette.z > 0.0 ) vg = 1.0 - smoothstep( 0.55, 1.0, length( ( wxz - uTopoVignette.xy ) / uTopoVignette.zw ) );
    vec3 wn = normalize( vTopoN );
    vec3 hl = normalize( vec3( -0.6, 0.9, -0.5 ) );
    float hill = clamp( ( dot( wn, hl ) - hl.y ) * 2.2, -1.0, 1.0 ) * min( uTopoLine.z, 0.08 ) * vg;

    // distance data: trail, stream, dash phase
    float trailD = 1e3, streamD = 1e3, dashPhase = 1.0;
    float flatZone = 1.0;
    #ifdef TOPO_SURFACE
      vec4 sm = texture2D( uTopoMap, ( wxz - uTopoBounds.xy ) * uTopoBounds.zw );
      trailD = sm.r * ${8.0.toFixed(1)};
      streamD = sm.g * ${8.0.toFixed(1)};
      dashPhase = sm.b;
      // trails and stream banks are carved into the mesh: keep their (meaningless) hillshade out
      flatZone = smoothstep( uTopoParams.x, uTopoParams.x + 2.5, trailD ) * smoothstep( uTopoParams.y, uTopoParams.y + 3.5, streamD );
    #endif
    hill *= flatZone;
    float tex = topoPaperTex( gl_FragCoord.xy );
    float paperAmt = smoothstep( 0.2, 0.9, m );
    vec3 paper = uTopoPaper * ( 1.0 + hill + tex * paperAmt );

    // ---- hand-tinted washes (multiplicative, like transparent watercolour) ----
    float wash = smoothstep( 1.0, 0.72, m ); // 0 at the pure map, 1 once fully tinted
    vec3 cw = paper;
    if ( wash > 0.0 ) {
      vec2 wp = wxz + vec2( topoPn( wxz * 0.11 ) - 0.5, topoPn( wxz * 0.11 + 7.0 ) - 0.5 ) * 7.0; // wobbly pigment edges
      float fo = 0.5 * topoPn( wp * 0.022 + 3.0 ) + 0.3 * topoPn( wp * 0.049 + 11.0 ) + 0.2 * topoPn( wp * 0.105 + 21.0 );
      float shade = 0.5 * topoPn( wp * 0.013 + 41.0 ) + 0.5 * topoPn( wp * 0.03 + 5.0 );
      float away = 0.65 + 0.35 * smoothstep( 2.0, 14.0, trailD ); // the forest thins out along the trail
      float dens = smoothstep( 0.36, 0.56, fo * away + 0.1 * ( 1.0 - away ) );
      float rim = 1.0 - smoothstep( 0.0, 0.05, abs( fo * away - 0.46 ) ); // pigment pools along the wash edge
      float grain = topoPn( gl_FragCoord.xy * 0.7 ) * 0.6 + topoPn( gl_FragCoord.xy * 0.23 + 4.0 ) * 0.4;
      float gran = 1.0 + ( grain - 0.5 ) * 0.5; // granulation
      vec3 greenA = vec3( 0.74, 0.85, 0.60 ), greenB = vec3( 0.50, 0.68, 0.42 ), gold = vec3( 0.90, 0.88, 0.62 );
      vec3 green = mix( greenA, greenB, smoothstep( 0.35, 0.8, shade ) );
      green = mix( green, gold, ( 1.0 - dens ) * 0.6 );
      float wv = ( 0.55 + 0.45 * dens ) * smoothstep( 0.0, 0.7, vg );
      vec3 tint = mix( vec3( 1.0 ), green, clamp( wv * wash * gran, 0.0, 1.0 ) );
      tint *= 1.0 - 0.10 * rim * dens * wash;
      cw = paper * tint;
      // pale ochre on the trail (irregular edge, spills a little past the band)
      float tn = topoPn( wxz * 0.9 ) - 0.5;
      float trailW = 1.0 - smoothstep( uTopoParams.x - 0.1 + tn * 0.7, uTopoParams.x + 0.8 + tn * 0.9, trailD );
      cw = mix( cw, paper * vec3( 0.90, 0.73, 0.44 ) * ( 0.94 + 0.12 * grain ), trailW * wash * 0.9 );
    }

    // ---- real terrain: the washes deepen into the lit ground ----
    float real = smoothstep( 0.62, 0.0, m );
    float bank = 1.0 - smoothstep( uTopoParams.y + 0.2, uTopoParams.y + 2.6, streamD );
    vec3 litAdj = mix( lit, lit * 0.62 + uTopoStream * 0.38, bank * smoothstep( 0.0, 0.5, m ) ); // banks keep a water-blue read
    vec3 c = mix( cw, litAdj, real );

    // ---- contour lines: stay through the washes, fade out while the terrain turns real ----
    float trailMask = 1.0 - smoothstep( uTopoParams.x, uTopoParams.x + 0.5, trailD );
    float channel = 1.0 - smoothstep( uTopoParams.y + 0.4, uTopoParams.y + 1.6, streamD );
    float inkAmt = smoothstep( 0.2, 0.6, m );
    float topoY = vTopoP.y;
    #ifdef TOPO_HEIGHT
      vec2 huv = ( wxz - uTopoBounds.xy ) * uTopoBounds.zw;
      if ( huv.x > 0.0 && huv.y > 0.0 && huv.x < 1.0 && huv.y < 1.0 ) topoY = topoHeight( huv );
    #endif
    float hh = topoY / max( uContourStep, 1e-3 );
    float thin = topoLine( hh, uTopoLine.x, 0.22, 0.5 );
    float idx = topoLine( hh * 0.2, uTopoLine.y, 0.12, 0.3 );
    vec3 idxCol = mix( uTopoContour, uTopoInk, 0.5 );
    float vis = inkAmt * ( 1.0 - trailMask ) * ( 1.0 - channel ) * vg;
    c = mix( c, uTopoContour, thin * vis );
    c = mix( c, idxCol, idx * vis );

    // ---- stream bed in blue (under the ribbon, so the water reads from the first frame) ----
    float bed = 1.0 - smoothstep( uTopoParams.y * 0.72, uTopoParams.y * 0.8, streamD );
    c = mix( c, uTopoStream, bed * smoothstep( 0.0, 0.5, m ) * ( 1.0 - smoothstep( 0.6, 0.9, m ) ) ); // the ribbon carries the blue at the map end (its ends fade out)

    // ---- dashed ink trail and station dots: the map furniture, ink fades as the terrain turns real ----
    #ifdef TOPO_SURFACE
      {
        float mpp0 = max( sqrt( length( dFdx( wxz ) ) * length( dFdy( wxz ) ) ), 1e-4 ); // metres per pixel (the 8-bit distance map has stepped derivatives)
        float tcover = clamp( 1.6 * kpx + 0.5 - trailD / mpp0, 0.0, 1.0 );
        float dw = clamp( 1.5 * mpp0 / ${TOPO_DASH_PERIOD.toFixed(2)} * 1.57, 0.02, 0.4 );
        float dash = smoothstep( ${DASH_DUTY.toFixed(2)} - dw, ${DASH_DUTY.toFixed(2)} + dw, dashPhase );
        c = mix( c, uTopoInk, tcover * dash * 0.85 * inkAmt );
      }
    #endif
    if ( uTopoStationCount > 0.5 && inkAmt > 0.0 ) {
      float mpp = max( sqrt( length( dFdx( wxz ) ) * length( dFdy( wxz ) ) ), 1e-4 );
      for ( int i = 0; i < 16; i++ ) {
        if ( float( i ) >= uTopoStationCount ) break;
        float dpx = distance( wxz, uTopoStations[ i ].xy ) / mpp;
        float dotR = 8.0 * kpx, halo = 3.5 * kpx;
        c = mix( c, uTopoPaper, clamp( dotR + halo + 0.5 - dpx, 0.0, 1.0 ) * inkAmt );
        c = mix( c, uTopoSaira, clamp( dotR + 0.5 - dpx, 0.0, 1.0 ) * inkAmt );
      }
    }

    // the terrain ends in a straight cut: while the map is on screen it dissolves into plain paper (= the clear colour)
    #ifdef TOPO_SURFACE
      {
        vec2 buv = ( wxz - uTopoBounds.xy ) * uTopoBounds.zw;
        float edge = smoothstep( 0.0, 0.08, min( min( buv.x, 1.0 - buv.x ), min( buv.y, 1.0 - buv.y ) ) );
        c = mix( uTopoPaper, c, mix( 1.0, edge, smoothstep( 0.1, 0.5, m ) ) );
      }
    #endif

    gl_FragColor.rgb = c;
  }
`;

// Water: real look at mix 0 (but never black seen from above), flat stream blue at the map end. Display-space colours.
const WATER_FRAG = /* glsl */ `
  {
    vec3 wv = normalize( cameraPosition - vWorld );
    float up = smoothstep( 0.5, 0.95, wv.y ); // seen from above the surface mirrors the pale canopy sky, not the dark bed
    vec3 col = gl_FragColor.rgb;
    vec3 skyCol = vec3( 0.13, 0.28, 0.29 ) + col * 0.5;
    col = mix( col, skyCol, up * 0.85 );
    col = mix( col, uTopoStream * 0.6, up * 0.3 );
    gl_FragColor.rgb = mix( col, uTopoStream, smoothstep( 0.0, 0.6, uTopoMix ) ); // flat blue at high mix: no glint or fresnel
    gl_FragColor.a *= 1.0 - vEnd * smoothstep( 0.6, 0.9, uTopoMix ); // the stream fades into the paper at its open ends
  }
`;

/**
 * Gives a material the topo look. Chain-safe: call it before or after applyWind / applyMoss / applyGroundSurface
 * (it calls the previously installed onBeforeCompile and extends the program cache key).
 *
 * - kind 'terrain' (default): Lambert/Standard ground. At uTopoMix = 1 it is a flat paper colour with contour lines
 *   from world height; no lighting, fog or shadows. If the material went through applyGroundSurface (its
 *   `userData.surface`), the trail band stays paper and `uTopoTrail` can draw it as a dashed ink line.
 * - kind 'water': at mix 1 the material is flat `uTopoStream` (keeps its own alpha).
 *
 * @param {THREE.Material} material
 * @param {{kind?: 'terrain'|'water'}} [opts]
 * @returns {THREE.Material} the same material
 */
export function applyTopo(material, opts = {}) {
  const kind = opts.kind ?? 'terrain';
  if (material.userData.topoKind) return material; // idempotent
  material.userData.topoKind = kind;
  if (kind !== 'terrain' && kind !== 'water') throw new Error(`applyTopo: unknown kind "${kind}"`);
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev.call(this, shader, renderer);
    if (kind === 'water') {
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 uTopoStream;\nvoid main() {')
        .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>\n${WATER_FRAG}`);
      return;
    }
    const s = material.userData.surface;
    if (s) {
      shader.uniforms.uTopoMap = s.uSurfaceMap;
      shader.uniforms.uTopoBounds = s.uSurfaceBounds;
      shader.uniforms.uTopoParams = s.uSurfaceParams;
    } else {
      shader.uniforms.uTopoParams = { value: new THREE.Vector4(0, 0, 0, 0) };
    }
    let define = s ? '#define TOPO_SURFACE\n' : '';
    const src = material.userData.surfaceSource;
    if (s && src?.heightAt) {
      if (!material.userData.topoHeight) material.userData.topoHeight = buildTopoHeightMap(src, opts.heightMapSize ?? 1024);
      const hm = material.userData.topoHeight;
      shader.uniforms.uTopoH = { value: hm.tex };
      shader.uniforms.uTopoHInfo = { value: new THREE.Vector3(hm.size, hm.min, hm.range) };
      define += '#define TOPO_HEIGHT\n';
    }
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${TERRAIN_VERT_DECL}void main() {`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${TERRAIN_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${define}${s ? '' : 'uniform vec4 uTopoParams;\n'}${TERRAIN_FRAG_DECL}void main() {`)
      .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>\n${TERRAIN_FRAG}`);
  };
  material.customProgramCacheKey = function customProgramCacheKey() {
    return `${prevKey.call(this)}|topo:${kind}`;
  };
  material.needsUpdate = true;
  return material;
}

const FOLIAGE_VERT_DECL = /* glsl */ `
uniform float uTopoMix;
uniform vec4 uTopoNear;
uniform vec2 uTopoGrow; // growth window inside a plant's own appearance: smoothstep(x, y, progress); y <= x = whole window
uniform sampler2D uTopoMap; // distance map of the ground (r = metres to the trail / 8); a 1x1 "far" texture when absent
uniform vec4 uTopoBounds;
uniform float uTopoTrailGuard; // 1 = keep growth off the trail and the station dots until the end of the dive
uniform vec3 uTopoStations[ 16 ];
uniform float uTopoStationCount;
varying float vTopoAppear;
varying vec3 vTopoW;
varying float vTopoOD;
float topoHash21( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
`;

// Before project_vertex (so it runs after wind's begin_vertex offset): instanced objects shrink toward their origin.
const FOLIAGE_VERT = /* glsl */ `
  {
    #ifdef USE_INSTANCING
      vec3 topoO = instanceMatrix[ 3 ].xyz;
    #else
      vec3 topoO = vec3( 0.0 );
    #endif
    vec3 topoOW = ( modelMatrix * vec4( topoO, 1.0 ) ).xyz;
    // per-instance threshold: the mix value below which this plant starts to grow back
    vTopoOD = distance( topoOW, uTopoNear.xyz );
    vTopoAppear = 1.0 - 0.9 * topoHash21( floor( topoOW.xz * 3.0 ) + 17.0 );
    if ( uTopoTrailGuard > 0.5 && uTopoMix > 0.0 ) {
      // plants on the trail, within 4 m of it or of a station dot only grow back once the map phase is over (mix < 0.35)
      float topoNear = 0.0;
      vec2 topoUv = ( topoOW.xz - uTopoBounds.xy ) * uTopoBounds.zw;
      if ( topoUv.x > 0.0 && topoUv.y > 0.0 && topoUv.x < 1.0 && topoUv.y < 1.0 ) topoNear = 1.0 - smoothstep( 3.0, 5.0, texture2D( uTopoMap, topoUv ).r * 8.0 );
      for ( int i = 0; i < 16; i++ ) {
        if ( float( i ) >= uTopoStationCount ) break;
        topoNear = max( topoNear, 1.0 - smoothstep( 3.0, 5.0, distance( topoOW.xz, uTopoStations[ i ].xy ) ) );
      }
      vTopoAppear = mix( vTopoAppear, min( vTopoAppear, 0.35 ), topoNear );
    }
    float topoU = clamp( ( vTopoAppear - uTopoMix ) / min( 0.3, vTopoAppear ), 0.0, 1.0 );
    float topoG = uTopoGrow.y > uTopoGrow.x ? smoothstep( uTopoGrow.x, uTopoGrow.y, topoU ) : smoothstep( 0.0, 1.0, topoU );
    #ifdef USE_INSTANCING
      transformed = topoO + ( transformed - topoO ) * mix( 0.0, 1.0, topoG );
    #endif
    #ifdef USE_INSTANCING
      vTopoW = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
    #else
      vTopoW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    #endif
  }
`;

const FOLIAGE_FRAG_DECL = /* glsl */ `
uniform vec4 uTopoNear;
uniform vec2 uTopoGrow;
varying float vTopoAppear;
varying vec3 vTopoW;
varying float vTopoOD;
float topoHash31( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}
`;

const FOLIAGE_FRAG = /* glsl */ `
  if ( uTopoNear.w > 0.0 ) {
    // camera clearance (map dive): anything within uTopoNear.w of the lens dissolves, whole plants by their origin
    float topoNd = min( distance( vTopoW, uTopoNear.xyz ), vTopoOD );
    float topoNk = smoothstep( uTopoNear.w * 0.85, uTopoNear.w, topoNd );
    if ( topoNk < 0.999 && topoHash31( floor( vTopoW * 40.0 ) ) > topoNk ) discard;
  }
  if ( uTopoMix > 0.0 ) {
    float topoU = clamp( ( vTopoAppear - uTopoMix ) / min( 0.3, vTopoAppear ), 0.0, 1.0 );
    float topoG = uTopoGrow.y > uTopoGrow.x ? smoothstep( uTopoGrow.x, uTopoGrow.y, topoU ) : smoothstep( 0.0, 1.0, topoU );
    // dissolve: a fine world-space dither carries the plant in while it also grows from its base
    if ( topoG <= 0.001 ) discard;
    #ifndef USE_INSTANCING
      // plain meshes cannot shrink toward an origin: they dissolve with a world-space dither. Instanced plants only scale
      // (a dither on a scaled trunk leaves star-shaped fragments).
      if ( topoHash31( floor( vTopoW * 28.0 ) ) > smoothstep( 0.0, 0.55, topoG ) ) discard;
    #endif
  }
`;

const GROW_DEFAULT = new THREE.Vector2(0, 0);
const GROW_DEFAULT4 = new THREE.Vector4(0, 0, 1, 1);
const FAR_TEX = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
FAR_TEX.needsUpdate = true;

/**
 * Makes foliage / trunks / props vanish in topo mode and "grow in" as `uTopoMix` goes 1 -> 0: each instance has its own
 * threshold (hash of its world position), shrinks toward its origin (instanced meshes only) and dissolves with a
 * world-space dither, so plants appear progressively instead of popping. At mix 0 the material is untouched.
 * Chain-safe like applyWind/applyMoss. Works with InstancedMesh and plain meshes (plain meshes dissolve as a whole).
 * Apply it to every flora, spot and fauna material.
 * @param {THREE.Material} material Lambert / Standard / Basic / Phong (not ShaderMaterial)
 * @returns {THREE.Material} the same material
 */
export function applyTopoFoliage(material) {
  if (material.userData.topoFoliage) return material; // idempotent: shared materials may be passed more than once
  material.userData.topoFoliage = true;
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev.call(this, shader, renderer);
    shader.uniforms.uTopoGrow ??= { value: GROW_DEFAULT };
    shader.uniforms.uTopoMap ??= { value: FAR_TEX };
    shader.uniforms.uTopoBounds ??= { value: GROW_DEFAULT4 };
    shader.uniforms.uTopoTrailGuard ??= { value: 0 };
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${FOLIAGE_VERT_DECL}void main() {`)
      .replace('#include <project_vertex>', `${FOLIAGE_VERT}\n#include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FOLIAGE_FRAG_DECL}void main() {`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FOLIAGE_FRAG}`)
      // highlights vanish as the map takes over (no glints on the leftovers while the mix is high)
      .replace('#include <opaque_fragment>', shader.fragmentShader.includes('reflectedLight')
        ? `  reflectedLight.directSpecular *= 1.0 - uTopoMix;
  reflectedLight.indirectSpecular *= 1.0 - uTopoMix;
#include <opaque_fragment>`
        : '#include <opaque_fragment>');
  };
  material.customProgramCacheKey = function customProgramCacheKey() {
    return `${prevKey.call(this)}|topofoliage`;
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Publishes the photo station positions to the topo shaders (dots on the map, up to 16). Call it whenever the stations
 * change (once per world / map layout). Allocation-free after the first call.
 * @param {ArrayLike<{x:number, z:number}>} stations world positions
 */
export function setTopoStations(stations) {
  const arr = topoUniforms.uTopoStations.value;
  const n = Math.min(arr.length, stations?.length ?? 0);
  for (let i = 0; i < n; i++) arr[i].set(stations[i].x, stations[i].z, 0);
  topoUniforms.uTopoStationCount.value = n;
}
