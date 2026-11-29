import { MeshBuilder, toRng, toColor, frame, range, addTube } from './builder.js';
import { addFrond } from './fern.js';
import { tileRect } from './leaf-atlas.js';

/**
 * @typedef {object} PalmParams
 * @property {number} [height=6] trunk height (m)
 * @property {number} [trunkRadius=0.1]
 * @property {number} [lean=0.4] horizontal drift of the crown (m)
 * @property {number} [leafCount=9] crown leaves
 * @property {number} [leafLength=1.8] frond length (m)
 * @property {number} [leafletCount=16] leaflet pairs per frond
 * @property {number} [leafletLength=0.4] longest leaflet (m)
 * @property {number} [leafletWidth=0.04]
 * @property {number} [droop=1.3] arch of the fronds in radians (higher = more drooping)
 * @property {number} [leafletDroop=0.6] leaflet hang angle (rad); leaflets form a V
 * @property {import('./builder.js').ColorLike} [trunkColor=0x6b5a45]
 * @property {import('./builder.js').ColorLike} [leafColor=0x2f6a2a]
 * @property {import('./builder.js').ColorLike} [leafTipColor=0x5a9a3a]
 * @property {import('./leaf-atlas.js').AtlasRef} [atlas] textured fronds ('pinnate' tile ribbons, see FrondParams.atlas); leafletCount sets ribbon count
 */

/**
 * Thin trunk topped by a crown of arching pinnate leaves. Origin at the trunk base.
 * aWindWeight: trunk 0 -> 0.3 with height^2; fronds 0.3 at the crown rising to 1 at leaflet tips.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {PalmParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createPalm(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const H = p.height ?? 6, R = p.trunkRadius ?? 0.1, lean = p.lean ?? 0.4, n = p.leafCount ?? 9;
  const b = new MeshBuilder();
  if (p.atlas) b.uvRemap = tileRect('solid');
  const dirA = rng() * Math.PI * 2;
  const top = { x: Math.cos(dirA) * lean, y: H, z: Math.sin(dirA) * lean };
  const steps = Math.max(6, Math.round(H * 2));
  const pts = [], radii = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({ x: top.x * t * t, y: H * t, z: top.z * t * t });
    radii.push(R * (1.5 - 0.5 * Math.min(1, t * 6)) * (1 - 0.2 * t));
  }
  const c0 = toColor(p.trunkColor ?? 0x6b5a45), c1 = c0.clone().multiplyScalar(0.8);
  addTube(b, pts, radii, { sides: 6, color0: c0, color1: c1, windFn: (q, t) => 0.3 * t * t, capEnd: false });
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0;
    const pitch = 1.0 - 1.1 * t + range(rng, -0.1, 0.1); // young leaves upright, old hanging
    b.withMatrix(frame(top.x, top.y, top.z, i * 2.39996 + range(rng, -0.2, 0.2), 0), () =>
      addFrond(b, rng, {
        length: (p.leafLength ?? 1.8) * range(rng, 0.85, 1.1), pitch, bend: (p.droop ?? 1.3) * (0.7 + 0.5 * t),
        pinnaCount: p.leafletCount ?? 16, pinnaLength: p.leafletLength ?? 0.4, pinnaWidth: p.leafletWidth ?? 0.04,
        leafletPitch: -(p.leafletDroop ?? 0.6), sweep: 0.8,
        color: p.leafColor ?? 0x2f6a2a, tipColor: p.leafTipColor ?? 0x5a9a3a,
        rachisColor: 0x6a7a35, windBase: 0.3, atlas: p.atlas,
      }));
  }
  return b.build({ mirrorCards: !p.atlas });
}
