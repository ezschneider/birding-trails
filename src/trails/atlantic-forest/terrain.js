import * as THREE from 'three';
import { makeNoise2D, fbm } from '../../engine/util/noise.js';
import { createTrail } from '../../engine/terrain/trail.js';
import { createStream, createWater } from '../../engine/terrain/water.js';
import { buildCrossing } from '../../engine/terrain/crossing.js';
import { makeHeightSampler } from '../../engine/terrain/heightfield.js';
import { smoothstep } from '../../engine/terrain/polyline.js';
import { createFlowingWaterMaterial } from '../../engine/shaders/water.js';

const HALF = 220;
const BOUNDS = { minX: -HALF, maxX: HALF, minZ: -HALF, maxZ: HALF };

// The trail stays on the valley floor (inside the rim) and crosses the stream once, around z = 15.
const TRAIL_POINTS = [
  [-62, -128], [-40, -108], [-22, -84], [-52, -62], [-30, -36], [-50, -10], [-22, 8],
  [12, 18], [35, 30], [25, 55], [50, 76], [38, 102],
];
const STREAM_POINTS = [[5, -170], [-5, -120], [8, -30], [-4, 50], [6, 125]];

const FLOOR = {
  humus: new THREE.Color(0x3a2d20),
  moss: new THREE.Color(0x4a6a2e),
  mossBright: new THREE.Color(0x6d8c3e),
  litter: new THREE.Color(0x6a4428),
  rock: new THREE.Color(0x4f4a3f),
};

/**
 * Atlantic Forest valley: floor sloping toward +Z, rim of ridges that closes the horizon on every side,
 * a ~350 m winding trail on the west bank, one stream crossed once by a wooden bridge.
 * @returns {{heightAt:(x:number,z:number)=>number, trailCurve:THREE.CatmullRomCurve3, trail:object,
 *   water:object, crossing:object|null, bounds:object, meshes:THREE.Object3D[], colorAt:Function, surface:object}}
 */
export function buildTerrain() {
  const noise = makeNoise2D(1337);
  const rawHeightAt = (x, z) => {
    const r = Math.hypot(x / HALF, z / HALF);
    // Rim peaks near r = 0.85 and tapers toward the bounds so the mesh edge never shows as a cliff.
    const rim = smoothstep(0.55, 0.88, r) * (1 - 0.85 * smoothstep(0.88, 1.08, r));
    const ridges = 58 * rim * rim * (0.65 + 0.7 * (0.5 + 0.5 * fbm(noise, x * 0.02 + 90, z * 0.02, 4)));
    return -0.035 * z                                  // valley floor falls toward +Z
      + 0.0011 * Math.min(Math.abs(x), 150) ** 2                               // side walls
      + ridges                                          // closing rim
      + 4.5 * fbm(noise, x * 0.012, z * 0.012, 4)       // rolling relief
      + 0.9 * noise(x * 0.06, z * 0.06);                // small hummocks
  };

  const trail = createTrail(TRAIL_POINTS, rawHeightAt, { width: 2.2, falloff: 3.5 });
  const waterMaterial = createFlowingWaterMaterial();
  const stream = createStream({ points: STREAM_POINTS, width: 3.4, rawHeightAt, material: waterMaterial });
  const water = createWater([stream]);
  const crossing = buildCrossing(trail, stream, { type: 'bridge' });
  const meshes = [...water.meshes];
  if (crossing) meshes.push(crossing.mesh);
  const heightAt = makeHeightSampler(rawHeightAt, { trail, water, decks: [crossing?.deck] });

  // Vertex colours carry only the broad palette (low frequency); the shader adds detail, trail and banks.
  const colorAt = (x, z, h, slope, out) => {
    const damp = 0.5 + 0.5 * fbm(noise, x * 0.03 + 40, z * 0.03 + 7, 3);
    const litter = 0.5 + 0.5 * fbm(noise, x * 0.05 + 11, z * 0.05 + 70, 3);
    out.copy(FLOOR.humus);
    out.lerp(FLOOR.moss, smoothstep(0.2, 0.6, damp));
    out.lerp(FLOOR.mossBright, smoothstep(0.62, 0.9, damp) * 0.5);
    out.lerp(FLOOR.litter, smoothstep(0.55, 0.85, litter) * 0.4);
    out.lerp(FLOOR.rock, smoothstep(0.55, 1.1, slope) * 0.8);
  };

  const surface = {
    bounds: BOUNDS,
    trailDistance: (x, z) => trail.distanceToTrail(x, z),
    streamDistance: (x, z) => water.streamDistance(x, z),
    trailHalfWidth: 1.15,
    trailSoft: 1.2,
    streamHalfWidth: 1.7,
    colors: { trailA: 0x8c7a58, trailB: 0x6e5e42, litter: 0x7a4a2a, humus: 0x2b2118, moss: 0x55782f, bank: 0x6a634e },
  };

  return { heightAt, trailCurve: trail.curve, trail, water, crossing, bounds: BOUNDS, meshes, colorAt, surface };
}
