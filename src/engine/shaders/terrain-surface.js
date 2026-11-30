import * as THREE from 'three';
import './shared.js';
import { NOISE_GLSL } from './noise.js';

const RANGE = 8; // metres encoded in the distance map
/** Length (m) of one dash + gap cycle of the topo trail line. */
export const TOPO_DASH_PERIOD = 4.8;

/**
 * @typedef {object} GroundSurface
 * @property {{minX:number,maxX:number,minZ:number,maxZ:number}} bounds
 * @property {(x:number,z:number)=>number} trailDistance metres to the trail centreline (Infinity if far)
 * @property {(x:number,z:number)=>number} streamDistance metres to the nearest water centreline
 * @property {number} trailHalfWidth  visual half width of the packed-earth strip
 * @property {number} [trailSoft]     width of the soft edge blend (default 1.1)
 * @property {(x:number,z:number)=>number} [trailArc] metres along the trail of the nearest point (topo dashed line)
 * @property {number} streamHalfWidth
 * @property {{trailA:number,trailB:number,litter:number,humus:number,moss:number,bank:number}} colors hex colours
 */

/** Builds an RG8 distance map (trail, stream) over the bounds. */
function buildDistanceMap(surface, size) {
  const { bounds: b } = surface;
  const data = new Uint8Array(size * size * 4);
  const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
  let k = 0;
  for (let j = 0; j < size; j++) {
    const z = b.minZ + ((j + 0.5) / size) * d;
    for (let i = 0; i < size; i++) {
      const x = b.minX + ((i + 0.5) / size) * w;
      data[k] = Math.min(RANGE, surface.trailDistance(x, z)) * (255 / RANGE);
      data[k + 1] = Math.min(RANGE, surface.streamDistance(x, z)) * (255 / RANGE);
      // B: dash phase along the trail (0.5 + 0.5 sin), only read by the topo dashed trail line; 255 = solid
      data[k + 2] = surface.trailArc && data[k] < 255
        ? (0.5 + 0.5 * Math.sin((surface.trailArc(x, z) / TOPO_DASH_PERIOD) * Math.PI * 2)) * 255
        : 255;
      data[k + 3] = 255;
      k += 4;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

const GROUND_FRAG = /* glsl */ `
  {
    vec2 gp = vGPos.xz;
    vec2 suv = ( gp - uSurfaceBounds.xy ) * uSurfaceBounds.zw;
    vec2 df = texture2D( uSurfaceMap, suv ).rg * ${RANGE.toFixed(1)};
    // domain warp + very large scale variation break up repetition
    vec2 warp = vec2( gNoise( gp * 0.035 + 3.0 ), gNoise( gp * 0.035 - 7.0 ) ) - 0.5;
    vec2 wp2 = gp + warp * 24.0;
    float n0 = gNoise( gp * 0.012 + 40.0 );
    float n1 = atmoFbm( wp2 * 0.09 );
    float n2 = gNoise( gp * 0.8 );
    float n3 = gNoise( gp * 3.7 + 11.0 );
    float n4 = gNoise( gp * 11.0 );
    // world-space micro detail, faded with distance to avoid shimmer. On slopes it is projected
    // triplanar-style from the screen-space normal derivative so it does not stretch down the hillside.
    float camDist = length( vGPos - cameraPosition );
    float detailFade = 1.0 - smoothstep( 14.0, 45.0, camDist );
    vec3 gn = normalize( cross( dFdx( vGPos ), dFdy( vGPos ) ) );
    vec3 tw = pow( abs( gn ), vec3( 4.0 ) );
    tw /= tw.x + tw.y + tw.z + 1e-4;
    float micro = 0.0;
    {
      vec3 q = vGPos * 9.0;
      float mTop = gNoise( q.xz ) * 0.55 + gNoise( q.xz * 2.3 + 5.0 ) * 0.3 + gNoise( q.xz * 5.1 ) * 0.15;
      float mX = gNoise( q.zy ) * 0.55 + gNoise( q.zy * 2.3 + 5.0 ) * 0.3 + gNoise( q.zy * 5.1 ) * 0.15;
      float mZ = gNoise( q.xy ) * 0.55 + gNoise( q.xy * 2.3 + 5.0 ) * 0.3 + gNoise( q.xy * 5.1 ) * 0.15;
      micro = mTop * tw.y + mX * tw.x + mZ * tw.z;
    }
    // procedural relief (metres): hummocks, leaf-litter lumps and fine grain; drives the normal perturbation below
    float nearB = 1.0 - smoothstep( 2.0, 9.0, camDist );
    // each bump octave fades by its pixel footprint: sub-pixel relief would turn the dFdx/dFdy normal gradient into streaks
    float fwB = sqrt( length( dFdx( gp ) ) * length( dFdy( gp ) ) );
    float bA = 1.0 - smoothstep( 0.2, 0.5, fwB * 4.1 );
    float bB = 1.0 - smoothstep( 0.2, 0.5, fwB * 14.0 );
    gBump = ( ( gNoise( gp * 0.55 + 70.0 ) - 0.5 ) * 0.22 * ( 1.0 - smoothstep( 40.0, 110.0, camDist ) )
            + ( gNoise( gp * 2.2 ) * 0.7 + mix( 0.5, gNoise( gp * 4.1 + 9.0 ), bA ) * 0.3 - 0.5 ) * 0.07 * ( 1.0 - smoothstep( 8.0, 40.0, camDist ) )
            + ( mix( 0.5, gNoise( gp * 14.0 ), bB ) - 0.5 ) * 0.02 * nearB );
    vec3 base = diffuseColor.rgb;
    base *= 0.85 + 0.3 * n0;

    // forest floor: fine mottling, dark humus, mossy patches, a few muted litter flecks
    base *= 0.74 + 0.52 * n3;
    base *= 1.0 + ( micro - 0.5 ) * 0.7 * detailFade;
    // close-range crisp layer (~2-30 cm): dark gaps, litter speckles, twig streaks and soil grain. Uses a hash that stays
    // well-conditioned at large coordinates (atmoHash degenerates into streaks at high frequency) and fades each octave
    // by the pixel footprint (fwidth), so grazing / distant pixels average out instead of aliasing or smearing.
    {
      float close = 1.0 - smoothstep( 6.0, 30.0, camDist );
      vec2 cp = gp + warp * 1.5; // gentle shift only: a strong domain warp shears fine detail into long streaks
      float fw = sqrt( length( dFdx( cp ) ) * length( dFdy( cp ) ) ); // geometric mean footprint: keeps across-view detail on grazing pixels
      float g1 = gNoise( cp * 6.0 + 3.0 );
      float g2 = mix( 0.5, gNoise( cp * 14.0 + 9.0 ), 1.0 - smoothstep( 0.25, 0.65, fw * 14.0 ) );
      float g3 = mix( 0.5, gNoise( cp * 31.0 + 21.0 ), 1.0 - smoothstep( 0.25, 0.65, fw * 31.0 ) );
      float gaps = smoothstep( 0.55, 0.28, g1 * 0.6 + g2 * 0.4 );
      float speck = smoothstep( 0.72, 0.9, g2 * 0.5 + g3 * 0.5 );
      vec2 tp = vec2( cp.x * 5.0 + cp.y * 2.0, cp.y * 22.0 - cp.x * 9.0 );
      float twig = smoothstep( 0.78, 0.9, mix( 0.5, gNoise( tp ), 1.0 - smoothstep( 0.25, 0.65, fw * 24.0 ) ) ) * smoothstep( 0.4, 0.6, g1 );
      base *= 1.0 - 0.55 * gaps * close;
      base = mix( base, uHumus * 0.55, twig * 0.6 * close );
      base += uLitter * 0.22 * speck * close;
      base *= 0.88 + 0.24 * g3 * close + 0.12 * ( 1.0 - close );
      // very near the camera (< ~9 m): finer grain and pebble flecks
      float near = 1.0 - smoothstep( 1.5, 9.0, camDist );
      float g4 = mix( 0.5, gNoise( cp * 58.0 + 5.0 ), 1.0 - smoothstep( 0.25, 0.65, fw * 58.0 ) );
      float g5 = mix( 0.5, gNoise( cp * 120.0 + 17.0 ), 1.0 - smoothstep( 0.25, 0.65, fw * 120.0 ) );
      float pebble = smoothstep( 0.66, 0.8, gNoise( cp * 24.0 + 40.0 ) );
      base *= 1.0 + ( ( g4 - 0.5 ) * 0.7 + ( g5 - 0.5 ) * 0.5 ) * near;
      base = mix( base, base * 0.55, smoothstep( 0.62, 0.8, g4 ) * 0.5 * near );
      base += uLitter * 0.14 * pebble * near;
    }
    // second detail scale (~0.3-0.6 m): leaf-sized patches that carry texture across the mid-ground where the
    // crisp layer has faded, so the foreground does not smear
    {
      float mid = 1.0 - smoothstep( 10.0, 40.0, camDist );
      float p1 = gNoise( gp * 2.1 + 31.0 );
      float p2 = gNoise( gp * 4.6 + 57.0 );
      float leafPatch = smoothstep( 0.35, 0.7, p1 * 0.6 + p2 * 0.4 );
      base *= mix( 1.0, 0.78 + 0.5 * leafPatch, mid * 0.8 );
      base = mix( base, uLitter * 0.7, smoothstep( 0.68, 0.85, p2 ) * 0.18 * mid );
    }
    float litterMask = smoothstep( 0.55, 0.8, atmoFbm( wp2 * 0.21 + 5.0 ) );
    float mossMask = smoothstep( 0.45, 0.72, n1 );
    base = mix( base, uHumus * ( 0.8 + 0.5 * n2 ), ( 1.0 - mossMask ) * 0.5 );
    base = mix( base, uMoss * ( 0.75 + 0.5 * n3 ) * ( 0.9 + 0.2 * micro ), mossMask * 0.6 );
    base = mix( base, uLitter * 0.8 * ( 0.7 + 0.6 * n2 ), litterMask * 0.14 );
    base = mix( base, uLitter, smoothstep( 0.74, 0.92, n4 * 0.55 + micro * 0.45 ) * 0.1 * detailFade );

    // trail: packed earth with a noisy, soft edge (distance field is bilinear-smooth)
    float edgeNoise = ( n2 - 0.5 ) * 0.6 + ( n3 - 0.5 ) * 0.3;
    float tHalf = uSurfaceParams.x;
    float tr = 1.0 - smoothstep( tHalf - 0.3 + edgeNoise, tHalf + uSurfaceParams.z + edgeNoise, df.x );
    vec3 trailCol = mix( uTrailA, uTrailB, n2 * 0.7 + n4 * 0.3 ) * ( 0.82 + 0.36 * n3 );
    trailCol = mix( trailCol, uLitter * 1.1, smoothstep( 0.68, 0.9, n4 * 0.6 + n3 * 0.5 ) * 0.55 );
    trailCol *= 1.0 + 0.16 * smoothstep( tHalf, 0.0, df.x ); // lighter, worn centre
    trailCol = mix( trailCol, base * 1.5, smoothstep( tHalf * 0.6, tHalf + uSurfaceParams.z, df.x ) * 0.5 ); // edge picks up litter
    base = mix( base, trailCol, tr * 0.92 );
    gBump *= 1.0 - 0.6 * tr; // compacted earth is smoother

    // stream bank: damp dark mud blending into the floor
    float bHalf = uSurfaceParams.y;
    float bk = 1.0 - smoothstep( bHalf, bHalf + 2.4, df.y );
    vec3 bankCol = mix( uBank * 0.4, uBank * 0.8, smoothstep( bHalf, bHalf + 1.6, df.y ) ) * ( 0.8 + 0.4 * n3 ); // wet dark band
    base = mix( base, bankCol, bk * 0.9 );
    // lighter wet-sand rim right at the waterline
    float wetRim = smoothstep( bHalf - 0.05, bHalf + 0.05, df.y ) * ( 1.0 - smoothstep( bHalf + 0.1, bHalf + 0.5, df.y ) );
    base = mix( base, uBank * 0.32 * ( 0.85 + 0.3 * n3 ), wetRim * 0.8 ); // thin, dark wet band at the waterline
    gBump *= 1.0 - 0.5 * bk;

    // hard-edged litter flecks and soil crumbs (~3-10 cm), contrasty so the near ground reads as crisp debris, not soft blotches
    {
      float nearC = 1.0 - smoothstep( 2.0, 12.0, camDist );
      float fwc = sqrt( length( dFdx( gp ) ) * length( dFdy( gp ) ) );
      vec2 fp = gp + warp * 0.8;
      float c1 = gNoise( fp * 17.0 + 7.0 );
      float c2 = gNoise( fp * 41.0 + 3.0 );
      float c3 = gNoise( fp * 26.0 + 61.0 );
      float aa = 0.5 * clamp( fwc * 20.0, 0.04, 0.5 );   // edge softness follows the pixel footprint
      float a1 = 1.0 - smoothstep( 0.25, 0.65, fwc * 17.0 );
      float a2 = 1.0 - smoothstep( 0.25, 0.65, fwc * 41.0 );
      float dark = smoothstep( 0.42 - aa, 0.42 + aa, 1.0 - c1 ) * a1;               // dark crumbs / gaps
      float light = smoothstep( 0.72 - aa, 0.72 + aa, c2 ) * a2;                     // pale grit
      float leaf = smoothstep( 0.7 - aa, 0.7 + aa, c3 ) * a1;                        // dry leaf fragments
      base *= 1.0 - 0.5 * dark * nearC;
      base = mix( base, uLitter * 1.1, leaf * 0.4 * nearC * ( 1.0 - 0.5 * tr ) );
      base *= 1.0 + ( c2 - 0.5 ) * 0.5 * tr * a2 * nearC; // grain on packed earth
      base += uLitter * 0.22 * light * nearC;
    }

    // canopy-filtered light: drifting dapple, lifted into warm pools at clearings
    float cm = atmoFbm( gp * uCanopy.y + vec2( uTime * uCanopy.z, uTime * uCanopy.z * 0.7 ) );
    float shade = smoothstep( 0.4, 0.62, cm );
    float pool = 0.0;
    for ( int i = 0; i < 8; i++ ) {
      if ( float( i ) >= uSpotCount ) break;
      vec4 sp = uSpots[ i ];
      pool = max( pool, 1.0 - smoothstep( sp.z * 0.3, sp.z * 1.25, distance( gp, sp.xy ) ) );
    }
    float k = clamp( shade * ( 1.0 - pool ), 0.0, 1.0 ) * uCanopy.x;
    base *= mix( vec3( 1.0 ), vec3( 0.5, 0.62, 0.58 ), k );
    base *= 1.0 + pool * uCanopy.w * vec3( 1.0, 0.88, 0.6 );
    diffuseColor.rgb = base;
  }
`;

/**
 * Upgrades the ground material with shader-side detail: smooth soft-edged trail strip, stream bank mud,
 * forest-floor mottling (humus / moss / reddish litter) and canopy dapple light. The trail colour is evaluated
 * per pixel from a distance map, so it is not tied to the mesh vertex density.
 * @param {THREE.Mesh} mesh ground mesh from buildTerrainMesh (MeshLambertMaterial)
 * @param {GroundSurface} surface
 * @param {{mapSize?: number}} [opts] mapSize: distance map resolution (default 1024)
 * @returns {() => void} dispose function
 */
export function applyGroundSurface(mesh, surface, opts = {}) {
  const material = mesh.material;
  const map = buildDistanceMap(surface, opts.mapSize ?? 1024);
  const b = surface.bounds;
  const c = surface.colors;
  const col = (h) => new THREE.Color(h);
  const uniforms = {
    uSurfaceMap: { value: map },
    uSurfaceBounds: { value: new THREE.Vector4(b.minX, b.minZ, 1 / (b.maxX - b.minX), 1 / (b.maxZ - b.minZ)) },
    uSurfaceParams: { value: new THREE.Vector4(surface.trailHalfWidth, surface.streamHalfWidth, surface.trailSoft ?? 1.1, 0) },
    uTrailA: { value: col(c.trailA) }, uTrailB: { value: col(c.trailB) },
    uLitter: { value: col(c.litter) }, uHumus: { value: col(c.humus) },
    uMoss: { value: col(c.moss) }, uBank: { value: col(c.bank) },
  };
  material.userData.surface = uniforms; // read by applyTopo (trail band, dashed trail)
  material.userData.surfaceSource = surface; // applyTopo builds the smoothed contour height map from surface.heightAt
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = function onBeforeCompile(shader, renderer) {
    prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vGPos;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vGPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `varying vec3 vGPos;
uniform sampler2D uSurfaceMap;
uniform vec4 uSurfaceBounds;
uniform vec4 uSurfaceParams;
uniform vec3 uTrailA, uTrailB, uLitter, uHumus, uMoss, uBank;
uniform float uTime;
uniform vec4 uCanopy;
uniform vec4 uSpots[ 8 ];
uniform float uSpotCount;
float gBump = 0.0;
${NOISE_GLSL}
float gHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float gNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( gHash( i ), gHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( gHash( i + vec2( 0.0, 1.0 ) ), gHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
void main() {`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  {
    // sunflecks: where the real shadow map lets the sun through (canopy gaps) lift a warm patch, using the
    // lit/shadowed ratio of the direct term so the flecks coincide with actual gaps.
    float albedoL = max( dot( diffuseColor.rgb, vec3( 0.3, 0.5, 0.2 ) ), 0.02 );
    float litRatio = dot( reflectedLight.directDiffuse, vec3( 0.3, 0.5, 0.2 ) ) / albedoL;
    float fleck = smoothstep( 0.06, 0.2, litRatio ) * step( 0.001, uCanopy.x );
    reflectedLight.directDiffuse *= 1.0 + fleck * vec3( 0.55, 0.42, 0.2 );
  }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // surface-gradient bump: perturb the smooth vertex normal with the procedural relief (no tangents needed)
    vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
    vec3 r1 = cross( q1, normal ), r2 = cross( normal, q0 );
    float det = dot( q0, r1 );
    vec3 grad = sign( det ) * ( dFdx( gBump ) * r1 + dFdy( gBump ) * r2 );
    normal = normalize( abs( det ) * normal - grad );
  }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GROUND_FRAG}`);
  };
  material.customProgramCacheKey = function customProgramCacheKey() { return `${prevKey.call(this)}|ground`; };
  material.needsUpdate = true;
  mesh.receiveShadow = true;
  return () => map.dispose();
}

/**
 * The trail bed and the stream channel are carved into the terrain, which makes the contour lines spike and break up where
 * they cross them. Inside a band around both, the height is replaced by a linear interpolation between the first
 * uncarved texels on either side (along the shorter of the row / column runs).
 * @param {GroundSurface} surface
 * @param {Float32Array} h heights (size x size, row = z); modified in place
 * @param {number} size
 */
function smoothAcrossCarving(surface, h, size) {
  const { bounds: b } = surface;
  const trailBand = surface.trailHalfWidth + (surface.trailSoft ?? 1.1) + 1.2;
  const streamBand = surface.streamHalfWidth + 3;
  const mask = new Uint8Array(size * size);
  let any = false;
  for (let j = 0; j < size; j++) {
    const z = b.minZ + ((j + 0.5) / size) * (b.maxZ - b.minZ);
    for (let i = 0; i < size; i++) {
      const x = b.minX + ((i + 0.5) / size) * (b.maxX - b.minX);
      if (surface.trailDistance(x, z) < trailBand || surface.streamDistance(x, z) < streamBand) { mask[j * size + i] = 1; any = true; }
    }
  }
  if (!any) return;
  const MAXRUN = 48;
  const out = Float32Array.from(h);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i;
      if (!mask[k]) continue;
      let l = 1; while (l <= MAXRUN && i - l >= 0 && mask[k - l]) l++;
      let r = 1; while (r <= MAXRUN && i + r < size && mask[k + r]) r++;
      let u = 1; while (u <= MAXRUN && j - u >= 0 && mask[k - u * size]) u++;
      let d = 1; while (d <= MAXRUN && j + d < size && mask[k + d * size]) d++;
      const okX = l <= MAXRUN && r <= MAXRUN && i - l >= 0 && i + r < size;
      const okZ = u <= MAXRUN && d <= MAXRUN && j - u >= 0 && j + d < size;
      if (okX && (!okZ || l + r <= u + d)) out[k] = h[k - l] + (h[k + r] - h[k - l]) * (l / (l + r));
      else if (okZ) out[k] = h[k - u * size] + (h[k + d * size] - h[k - u * size]) * (u / (u + d));
    }
  }
  h.set(out);
}

/**
 * Smoothed height map for the topo contour lines (16-bit height in RG8, 3x3 blurred): the contours follow this field instead of
 * the (coarse, faceted) mesh, so they are smooth even where the terrain mesh is decimated. Built from `surface.heightAt`.
 * @param {GroundSurface & {heightAt: (x:number,z:number)=>number}} surface
 * @param {number} size texels per side
 * @returns {{tex: THREE.DataTexture, size: number, min: number, range: number}}
 */
export function buildTopoHeightMap(surface, size) {
  const { bounds: b } = surface;
  const h = new Float32Array(size * size);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < size; j++) {
    const z = b.minZ + ((j + 0.5) / size) * (b.maxZ - b.minZ);
    for (let i = 0; i < size; i++) {
      const v = surface.heightAt(b.minX + ((i + 0.5) / size) * (b.maxX - b.minX), z);
      h[j * size + i] = v;
      if (v < lo) lo = v; if (v > hi) hi = v;
    }
  }
  smoothAcrossCarving(surface, h, size);
  const range = Math.max(hi - lo, 1e-3);
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let s = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const jj = j + dj, ii = i + di;
        if (jj < 0 || ii < 0 || jj >= size || ii >= size) continue;
        s += h[jj * size + ii]; n++;
      }
      const q = Math.round(((s / n - lo) / range) * 65535);
      const k = (j * size + i) * 4;
      data[k] = q >> 8; data[k + 1] = q & 255; data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return { tex, size, min: lo, range };
}
