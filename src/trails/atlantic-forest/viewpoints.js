import { buildTerrain } from './terrain.js';
import preset, { CLEARINGS } from './atmosphere.js';
import { resolveSpots } from '../../engine/atmosphere/spots.js';

const EYE = 1.65;
const terrain = buildTerrain();
const trailAt = (u) => terrain.trailCurve.getPointAt(Math.min(1, Math.max(0, u)));
const rad = Math.PI / 180;
// Horizontal unit vector toward the sun.
const SUN = { x: Math.cos(preset.sun.azimuth * rad), z: Math.sin(preset.sun.azimuth * rad) };

/** @param {{x:number,z:number}} p @param {number} y offset above ground */
const at = (p, y = EYE) => ({ x: p.x, y, z: p.z });

const start = trailAt(0.005);
const startAhead = trailAt(0.05);

const winding = trailAt(0.15);
const windingAhead = trailAt(0.33);

const dk = terrain.crossing.deck; // x, z, dx, dz: crossing centre and trail direction
const c = { x: dk.x, z: dk.z, dirX: dk.dx, dirZ: dk.dz };
const bridgeView = { x: c.x - c.dirX * 8 - c.dirZ * 3, z: c.z - c.dirZ * 8 + c.dirX * 3 };

// Raised side view onto the crossing, aimed at the deck centre so the stream crossing is the subject.
const streamHigh = { x: c.x + c.dirX * 9 - c.dirZ * 9, z: c.z + c.dirZ * 9 + c.dirX * 9 };

const clearing = resolveSpots(CLEARINGS, terrain)[1];
const clearingCam = { x: clearing.x - SUN.x * 3 - SUN.z * 10, z: clearing.z - SUN.z * 3 + SUN.x * 10 };

/**
 * Six composed views, used as the project's screenshot set. `relative: true` means y is an offset above the ground.
 * 1 trail start, 2 winding trail, 3 stream and bridge, 4 raised view down onto the stream crossing,
 * 5 clearing with god rays, 6 valley overview from a high point.
 * @type {{position:{x:number,y:number,z:number}, target:{x:number,y:number,z:number}, relative:true}[]}
 */
export default [
  { relative: true, position: at(start), target: at(startAhead, 1.5) },
  { relative: true, position: at(winding, 3.2), target: at(windingAhead, 0.5) },
  { relative: true, position: at(bridgeView, 3.4), target: at(c, -0.3) },
  { relative: true, position: at(streamHigh, 4.5), target: at(c, 1.3) },
  { relative: true, position: at(clearingCam, 1.6), target: { x: clearing.x + SUN.x * 6, y: 4, z: clearing.z + SUN.z * 6 } },
  { relative: true, position: { x: -125, y: 16, z: -44 }, target: { x: 12, y: -4, z: 50 } },
];
