import * as THREE from 'three';
import { createLiana } from '../../../engine/flora-kit/index.js';
import { addTube, MeshBuilder, toColor } from '../../../engine/flora-kit/builder.js';
import { mulberry32 } from '../../../engine/util/rng.js';
import { makeMaterial, merge } from './common.js';

const COLORS = [0x4a3b2a, 0x3b3023, 0x544632, 0x4a5030];

/**
 * Lianas: sagging cords between neighbouring canopy trees, hanging strands that reach down toward
 * eye level, and a few woody vines spiralling up trunks. Geometry is merged per 64 m cell
 * (one draw call per visible cell), wind sways the middle of every span.
 * @param {ReturnType<import('./env.js').createEnv>} env
 * @param {{x:number,y:number,z:number,radius:number,height:number,scale:number}[]} trees
 */
export function buildLianas(env, trees) {
  const rng = mulberry32(9101);
  const near = trees.filter((t) => env.trailD(t.x, t.z) < 80);
  // Spatial hash of host trees (8 m cells).
  const CS = 8;
  const grid = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  for (const t of near) {
    const k = key(Math.floor(t.x / CS), Math.floor(t.z / CS));
    const l = grid.get(k);
    if (l) l.push(t); else grid.set(k, [t]);
  }
  const radiusAt = (t, h) => t.radius * (1 - 0.45 * Math.min(1, h / t.height)) + 0.03;

  /** @type {Map<string, THREE.BufferGeometry[]>} */
  const cells = new Map();
  const CELL = 96;
  const add = (g, x, z) => {
    const id = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    const l = cells.get(id);
    if (l) l.push(g); else cells.set(id, [g]);
  };

  const spans = Math.round(520 * env.k);
  let made = 0;
  for (let n = 0; n < near.length * 6 && made < spans; n++) {
    const a = near[Math.floor(rng() * near.length)];
    const gi = Math.floor(a.x / CS), gj = Math.floor(a.z / CS);
    const ci = gi + Math.floor(rng() * 3) - 1, cj = gj + Math.floor(rng() * 3) - 1;
    const list = grid.get(key(ci, cj));
    if (!list) continue;
    const b = list[Math.floor(rng() * list.length)];
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (b === a || d < 4.5 || d > 15) continue;
    const ha = 7 + rng() * 17, hb = 5 + rng() * 17;
    const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
    const ra = radiusAt(a, ha), rb = radiusAt(b, hb);
    const from = { x: a.x + dx * ra, y: a.y + ha, z: a.z + dz * ra };
    const to = { x: b.x - dx * rb, y: b.y + hb, z: b.z - dz * rb };
    const withLeaves = rng() < 0.35;
    const sag = 1.0 + d * (0.12 + rng() * 0.12), rad = 0.04 + rng() * 0.06, col = COLORS[Math.floor(rng() * COLORS.length)];
    const strands = rng() < 0.4 ? 2 : 1;
    for (let s = 0; s < strands; s++) {
      const g = createLiana(rng, {
        from, to, sag: sag * (1 + s * 0.12), radius: rad * (s ? 0.7 : 1), segments: 12, wobble: 0.5 + s * 0.2, color: col,
        leaves: s === 0 && withLeaves ? { count: 9, size: 0.34, color: 0x356a2c, tipColor: 0x6f9a3a } : null,
      });
      add(g, (from.x + to.x) / 2, (from.z + to.z) / 2);
    }
    made++;
  }

  // Hanging strands: from the crown down to near eye level, almost straight.
  const strands = Math.round(260 * env.k);
  for (let n = 0; n < strands && near.length; n++) {
    const t = near[Math.floor(rng() * near.length)];
    const ang = rng() * Math.PI * 2, r = radiusAt(t, 15) + 0.1;
    const top = 17 + rng() * 9;
    const x = t.x + Math.cos(ang) * r, z = t.z + Math.sin(ang) * r;
    const gy = env.groundAt(x, z);
    const low = rng() < 0.7 ? 1.8 + rng() * 2.5 : 0.3;
    const g = createLiana(rng, {
      from: { x, y: t.y + top, z }, to: { x: x + (rng() - 0.5) * 1.4, y: gy + low, z: z + (rng() - 0.5) * 1.4 },
      sag: -0.15, radius: 0.035 + rng() * 0.035, segments: 10, wobble: 0.55, color: COLORS[Math.floor(rng() * COLORS.length)],
      leaves: rng() < 0.3 ? { count: 7, size: 0.28, color: 0x356a2c, tipColor: 0x6f9a3a } : null,
    });
    add(g, x, z);
  }

  // Woody vines spiralling up trunks.
  const spirals = Math.round(160 * env.k);
  for (let n = 0; n < spirals && near.length; n++) {
    const t = near[Math.floor(rng() * near.length)];
    const sp = 0.06 + rng() * 0.04, turns = 1.5 + rng() * 2, top = 8 + rng() * 14, a0 = rng() * 6.28, dir = rng() < 0.5 ? 1 : -1;
    const pts = [], rad = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, h = 0.6 + (top - 0.6) * u;
      const a = a0 + dir * turns * Math.PI * 2 * u, r = radiusAt(t, h) + 0.035;
      pts.push({ x: t.x + Math.cos(a) * r, y: t.y + h, z: t.z + Math.sin(a) * r });
      rad.push(sp - 0.025 * u);
    }
    const b = new MeshBuilder();
    addTube(b, pts, rad, { sides: 5, color0: toColor(0x3f3326), color1: toColor(0x4a4030), windFn: () => 0, capEnd: false });
    add(b.build(), t.x, t.z);
  }

  const { material, depth } = makeMaterial({ translucency: 0.3, wind: { strength: 0.35, frequency: 0.9, flutter: 0.15 } });
  const group = new THREE.Group();
  /** @type {{cx:number, cz:number, mesh:THREE.Mesh}[]} */
  const meshes = [];
  for (const [id, list] of cells) {
    const [ix, iz] = id.split(',').map(Number);
    const mesh = new THREE.Mesh(merge(list), material);
    mesh.customDepthMaterial = depth;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = false;
    group.add(mesh);
    meshes.push({ cx: (ix + 0.5) * CELL, cz: (iz + 0.5) * CELL, mesh });
    for (const g of list) g.dispose();
  }
  let scale = 1;
  const cull = 115;
  return {
    group,
    count: made + strands + spirals,
    update(cam) {
      const c = (cull * scale + CELL * 0.71) ** 2;
      for (let i = 0; i < meshes.length; i++) {
        const m = meshes[i], dx = m.cx - cam.x, dz = m.cz - cam.z;
        m.mesh.visible = dx * dx + dz * dz < c;
      }
    },
    setDistanceScale(v) { scale = v; },
    dispose() { for (const m of meshes) m.mesh.geometry.dispose(); group.clear(); },
  };
}
