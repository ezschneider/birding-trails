import * as THREE from 'three';
import './shared.js';
import { NOISE_GLSL } from './noise.js';

const RANGE = 8; // metres encoded in the distance map

/**
 * @typedef {object} GroundSurface
 * @property {{minX:number,maxX:number,minZ:number,maxZ:number}} bounds
 * @property {(x:number,z:number)=>number} trailDistance metres to the trail centreline (Infinity if far)
 * @property {(x:number,z:number)=>number} streamDistance metres to the nearest water centreline
 * @property {number} trailHalfWidth  visual half width of the packed-earth strip
 * @property {number} [trailSoft]     width of the soft edge blend (default 1.1)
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
    float n1 = atmoFbm( gp * 0.09 );
    float n2 = atmoNoise( gp * 0.8 );
    float n3 = atmoNoise( gp * 3.7 + 11.0 );
    float n4 = atmoNoise( gp * 11.0 );
    vec3 base = diffuseColor.rgb;

    // forest floor: fine mottling, reddish litter patches, mossy patches, leaf specks
    base *= 0.72 + 0.56 * n3;
    float litterMask = smoothstep( 0.5, 0.74, atmoFbm( gp * 0.21 + 5.0 ) );
    float mossMask = smoothstep( 0.52, 0.78, n1 );
    base = mix( base, uLitter * ( 0.7 + 0.6 * n2 ), litterMask * 0.38 );
    base = mix( base, uMoss * ( 0.75 + 0.5 * n3 ), mossMask * 0.6 );
    base = mix( base, uHumus, ( 1.0 - mossMask ) * ( 1.0 - litterMask ) * 0.3 );
    base = mix( base, uLitter * 1.3, smoothstep( 0.72, 0.9, n4 * 0.55 + n3 * 0.45 ) * 0.35 );

    // trail: packed earth with a noisy, soft edge (distance field is bilinear-smooth)
    float edgeNoise = ( n2 - 0.5 ) * 0.6 + ( n3 - 0.5 ) * 0.3;
    float tHalf = uSurfaceParams.x;
    float tr = 1.0 - smoothstep( tHalf - 0.3 + edgeNoise, tHalf + uSurfaceParams.z + edgeNoise, df.x );
    vec3 trailCol = mix( uTrailA, uTrailB, n2 * 0.7 + n4 * 0.3 ) * ( 0.82 + 0.36 * n3 );
    trailCol = mix( trailCol, uLitter * 1.1, smoothstep( 0.68, 0.9, n4 * 0.6 + n3 * 0.5 ) * 0.55 );
    trailCol *= 0.9 + 0.2 * smoothstep( tHalf, 0.0, df.x ); // slightly lighter, worn centre
    base = mix( base, trailCol, tr * 0.92 );

    // stream bank: damp dark mud blending into the floor
    float bHalf = uSurfaceParams.y;
    float bk = 1.0 - smoothstep( bHalf, bHalf + 2.4, df.y );
    vec3 bankCol = mix( uBank * 0.55, uBank, smoothstep( bHalf, bHalf + 1.6, df.y ) ) * ( 0.8 + 0.4 * n3 );
    base = mix( base, bankCol, bk * 0.9 );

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
${NOISE_GLSL}
void main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GROUND_FRAG}`);
  };
  material.customProgramCacheKey = function customProgramCacheKey() { return `${prevKey.call(this)}|ground`; };
  material.needsUpdate = true;
  mesh.receiveShadow = true;
  return () => map.dispose();
}
