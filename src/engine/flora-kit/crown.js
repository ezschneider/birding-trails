import { MeshBuilder, toRng, toColor, range } from './builder.js';
import { resolveTile, tileU, tileV } from './leaf-atlas.js';

/**
 * @typedef {object} CrownParams
 * @property {number} [radius=1.2] horizontal radius of the crown volume (m)
 * @property {number} [height=radius*1.4] full vertical extent (m)
 * @property {number} [cardCount=44] cluster cards (2 triangles each)
 * @property {number} [cardSize=radius*0.95] edge length of a card (m); randomised 0.75..1.25
 * @property {import('./leaf-atlas.js').TileName|string|string[]} [tile=['cluster0','cluster1','cluster2']] atlas tile(s)
 * @property {import('./builder.js').ColorLike} [color=0x2f6b2a] colour of shaded interior / underside
 * @property {import('./builder.js').ColorLike} [tipColor=0x6aa040] colour of the sunlit outer top
 * @property {number} [outward=0.7] 0..1 how strongly cards face away from the centre (0 = random)
 * @property {number} [softNormals=0.85] 0..1 blend of vertex normals toward the crown sphere
 *   (soft ball shading instead of per-card lighting); use a material with `softNormals: true`
 * @property {number} [wind=0.5] aWindWeight of the crown core; outer cards flutter up to +0.45
 * @property {number} [bottomFlat=0.5] 0..1 flattens the underside of the volume (canopy crowns are flat below)
 */

const _u = [0, 0, 0], _v = [0, 0, 0];
const DEFAULT_TILES = ['cluster0', 'cluster1', 'cluster2'];
const CORNERS = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];

/**
 * Adds a volumetric crown (many crossed, randomly oriented cluster cards) centred on `center`.
 * Transform note: positions go through `b.matrix`, but soft normals assume the matrix is a pure
 * translation/identity (the tree generator calls it at identity).
 * @param {MeshBuilder} b
 * @param {() => number} rng
 * @param {CrownParams} p
 * @param {{x:number,y:number,z:number}} [center]
 */
export function addCrownCluster(b, rng, p = {}, center = { x: 0, y: 0, z: 0 }) {
  const R = p.radius ?? 1.2, H = (p.height ?? R * 1.4) / 2;
  const n = p.cardCount ?? 44;
  const size = p.cardSize ?? R * 0.95;
  const outward = p.outward ?? 0.7, soft = p.softNormals ?? 0.85, w0 = p.wind ?? 0.5;
  const flat = p.bottomFlat ?? 0.5;
  const dark = toColor(p.color ?? 0x2f6b2a), light = toColor(p.tipColor ?? 0x6aa040);
  const c = dark.clone();
  const prevCard = b.cardMode;
  b.cardMode = true;
  for (let i = 0; i < n; i++) {
    // direction on the unit sphere, positions biased to the outer shell so the crown reads closed
    const z = rng() * 2 - 1, a = rng() * Math.PI * 2, rxy = Math.sqrt(1 - z * z);
    let dx = rxy * Math.cos(a), dy = z, dz = rxy * Math.sin(a);
    const shell = 0.45 + 0.55 * Math.sqrt(rng());
    if (dy < 0) dy *= 1 - flat * 0.7;
    const px = center.x + dx * R * shell, py = center.y + dy * H * shell, pz = center.z + dz * R * shell;
    // card normal: outward + random + a little sky bias
    const rx = rng() * 2 - 1, ry = rng() * 2 - 1, rz = rng() * 2 - 1;
    let nx = dx * outward + rx * (1 - outward) + 0.0, ny = dy * outward + ry * (1 - outward) + 0.25, nz = dz * outward + rz * (1 - outward);
    let nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    // tangent basis with a random roll
    const hx = Math.abs(ny) > 0.9 ? 1 : 0, hy = Math.abs(ny) > 0.9 ? 0 : 1;
    _u[0] = hy * nz; _u[1] = -hx * nz; _u[2] = hx * ny - hy * nx; // cross(h, n) with h = (hx, hy, 0)
    const ul = Math.hypot(_u[0], _u[1], _u[2]) || 1; _u[0] /= ul; _u[1] /= ul; _u[2] /= ul;
    _v[0] = ny * _u[2] - nz * _u[1]; _v[1] = nz * _u[0] - nx * _u[2]; _v[2] = nx * _u[1] - ny * _u[0];
    const roll = rng() * Math.PI * 2, cr = Math.cos(roll), sr = Math.sin(roll);
    const ux = _u[0] * cr + _v[0] * sr, uy = _u[1] * cr + _v[1] * sr, uz = _u[2] * cr + _v[2] * sr;
    const vx = -_u[0] * sr + _v[0] * cr, vy = -_u[1] * sr + _v[1] * cr, vz = -_u[2] * sr + _v[2] * cr;
    const hs = size * range(rng, 0.75, 1.25) / 2;
    const rect = resolveTile({ tile: p.tile ?? DEFAULT_TILES }, 'cluster0', rng);
    // shading: darker deep inside and underneath, lighter on the sunlit outer top
    const lit = Math.min(1, Math.max(0, shell * 0.9 + (dy * 0.5 + 0.5) * 0.5 - 0.35)) * range(rng, 0.85, 1.15);
    c.copy(dark).lerp(light, Math.min(1, lit));
    const wnd = Math.min(1, w0 + 0.45 * shell * rng());
    const ids = [];
    for (let k = 0; k < 4; k++) {
      const [cu, cv, s, t] = CORNERS[k];
      const x = px + ux * hs * cu + vx * hs * cv, y = py + uy * hs * cu + vy * hs * cv, zz = pz + uz * hs * cu + vz * hs * cv;
      const id = b.vert(x, y, zz, c, tileU(rect, s), tileV(rect, t), wnd, true);
      // soft normal: from the crown centre (ellipsoid-scaled) blended with the card normal
      let sx = (x - center.x) / R, sy = (y - center.y) / H + 0.2, sz = (zz - center.z) / R;
      const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
      let qx = sx * soft + nx * (1 - soft), qy = sy * soft + ny * (1 - soft), qz = sz * soft + nz * (1 - soft);
      const ql = Math.hypot(qx, qy, qz) || 1;
      b.setNormal(id, qx / ql, qy / ql, qz / ql);
      ids.push(id);
    }
    b.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  b.cardMode = prevCard;
}

/**
 * Volumetric canopy crown: `cardCount` textured cluster cards scattered in an ellipsoid shell,
 * randomly oriented (crossed), vertex-shaded dark inside / light on the outer top, with soft
 * spherical normals. Origin at the crown centre. aWindWeight `wind`..`wind+0.45`.
 * Use with createFoliageMaterial({atlas, softNormals: true}). For a far LOD pass a lower `cardCount`
 * and bigger `cardSize` with the same seed.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {CrownParams} [p]
 * @returns {import('three').BufferGeometry}
 */
export function createCrownCluster(rngOrSeed, p = {}) {
  const b = new MeshBuilder();
  addCrownCluster(b, toRng(rngOrSeed), p);
  return b.build({ mirrorCards: false });
}
