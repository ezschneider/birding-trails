import * as THREE from 'three';
import { topoUniforms } from './shared.js';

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
#ifdef TOPO_SURFACE
uniform sampler2D uTopoMap;
uniform vec4 uTopoBounds;
uniform vec4 uTopoParams;
#endif

// anti-aliased line coverage: h is the contour coordinate (lines at integers), widthPx the constant screen width
float topoLine( float h, float widthPx, float fadeLo, float fadeHi ) {
  float fw = max( fwidth( h ), 1e-5 );
  float dpx = abs( fract( h - 0.5 ) - 0.5 ) / fw;
  float cover = clamp( widthPx * 0.5 + 0.5 - dpx, 0.0, 1.0 );
  return cover * ( 1.0 - smoothstep( fadeLo, fadeHi, fw ) ); // lines closer than a few px dissolve instead of aliasing
}
`;

// Runs after colorspace_fragment: gl_FragColor.rgb is the lit, tone-mapped display colour (fog still to come, and
// atmoFogAmount is already scaled by 1 - uTopoMix).
const TERRAIN_FRAG = /* glsl */ `
  if ( uTopoMix > 0.0 ) {
    float m = uTopoMix;
    vec3 lit = gl_FragColor.rgb;
    float L = dot( lit, vec3( 0.2126, 0.7152, 0.0722 ) );

    // faint hillshade from a fixed north-west light (relative to flat ground)
    float vg = 1.0; // edge vignette: lines and hillshade fade out toward uTopoVignette's ellipse
    if ( uTopoVignette.z > 0.0 ) vg = 1.0 - smoothstep( 0.55, 1.0, length( ( vTopoP.xz - uTopoVignette.xy ) / uTopoVignette.zw ) );
    vec3 wn = normalize( vTopoN );
    vec3 hl = normalize( vec3( -0.6, 0.9, -0.5 ) );
    float hill = clamp( ( dot( wn, hl ) - hl.y ) * 2.2, -1.0, 1.0 ) * min( uTopoLine.z, 0.08 ) * vg;
    vec3 paper = uTopoPaper * ( 1.0 + hill );

    // 1) colour desaturates and the contrast flattens, 2) the colour drifts to paper
    vec3 c = mix( lit, vec3( L ), smoothstep( 0.0, 0.55, m ) );
    c = mix( c, vec3( mix( L, 0.62, 0.7 ) ) * ( paper / max( uTopoPaper, vec3( 1e-3 ) ) ) * vec3( 1.0, 0.98, 0.93 ), smoothstep( 0.1, 0.7, m ) );
    c = mix( c, paper, smoothstep( 0.35, 1.0, m ) );

    // trail band and distance data
    float trailD = 1e3;
    float dashPhase = 1.0;
    #ifdef TOPO_SURFACE
      vec2 suv = ( vTopoP.xz - uTopoBounds.xy ) * uTopoBounds.zw;
      vec4 sm = texture2D( uTopoMap, suv );
      trailD = sm.r * ${8.0.toFixed(1)};
      dashPhase = sm.b;
    #endif
    float trailMask = 1.0 - smoothstep( uTopoParams.x, uTopoParams.x + 0.5, trailD );

    // contour lines (fade in while the lighting flattens): thin every uContourStep, index every 5th
    float lineAmt = smoothstep( 0.2, 0.75, m );
    float hh = vTopoP.y / max( uContourStep, 1e-3 );
    float thin = topoLine( hh, uTopoLine.x, 0.22, 0.5 );
    float idx = topoLine( hh * 0.2, uTopoLine.y, 0.12, 0.3 );
    vec3 idxCol = mix( uTopoContour, uTopoInk, 0.5 );
    float vis = lineAmt * ( 1.0 - trailMask ) * vg;
    c = mix( c, uTopoContour, thin * vis );
    c = mix( c, idxCol, idx * vis );

    // optional dashed ink trail line (for the pre-rendered topo image)
    #ifdef TOPO_SURFACE
      if ( uTopoTrail > 0.5 ) {
        float tw = max( fwidth( trailD ), 1e-5 );
        float tcover = clamp( uTopoLine.w * 0.5 + 0.5 - trailD / tw, 0.0, 1.0 );
        float dw = max( fwidth( dashPhase ), 1e-4 );
        float dash = smoothstep( ${DASH_DUTY.toFixed(2)} - dw, ${DASH_DUTY.toFixed(2)} + dw, dashPhase );
        c = mix( c, uTopoInk, tcover * dash * smoothstep( 0.8, 1.0, m ) );
      }
    #endif

    gl_FragColor.rgb = c;
  }
`;

const WATER_FRAG = /* glsl */ `
  gl_FragColor.rgb = mix( gl_FragColor.rgb, uTopoStream, smoothstep( 0.1, 0.85, uTopoMix ) );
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
    const define = s ? '#define TOPO_SURFACE\n' : '';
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
varying float vTopoAppear;
varying vec3 vTopoW;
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
    vTopoAppear = 1.0 - 0.9 * topoHash21( floor( topoOW.xz * 3.0 ) + 17.0 );
    float topoG = smoothstep( 0.0, 1.0, clamp( ( vTopoAppear - uTopoMix ) / min( 0.3, vTopoAppear ), 0.0, 1.0 ) );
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
varying float vTopoAppear;
varying vec3 vTopoW;
float topoHash31( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}
`;

const FOLIAGE_FRAG = /* glsl */ `
  if ( uTopoMix > 0.0 ) {
    float topoG = smoothstep( 0.0, 1.0, clamp( ( vTopoAppear - uTopoMix ) / min( 0.3, vTopoAppear ), 0.0, 1.0 ) );
    // dissolve: a fine world-space dither carries the plant in while it also grows from its base
    if ( topoG <= 0.001 || topoHash31( floor( vTopoW * 28.0 ) ) > smoothstep( 0.0, 0.55, topoG ) ) discard;
  }
`;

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
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${FOLIAGE_VERT_DECL}void main() {`)
      .replace('#include <project_vertex>', `${FOLIAGE_VERT}\n#include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FOLIAGE_FRAG_DECL}void main() {`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FOLIAGE_FRAG}`);
  };
  material.customProgramCacheKey = function customProgramCacheKey() {
    return `${prevKey.call(this)}|topofoliage`;
  };
  material.needsUpdate = true;
  return material;
}
