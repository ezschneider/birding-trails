import * as THREE from 'three';
import { MeshBuilder, toRng, toColor, frame, range, addTube } from './builder.js';
import { addLeaf } from './leaf.js';
import { addCrownCluster } from './crown.js';
import { tileRect } from './leaf-atlas.js';

/**
 * @typedef {object} TreeLeafParams default leaf cluster placed at branch tips
 * @property {import('./leaf.js').LeafShape} [shape='oval']
 * @property {number} [size=0.8] leaf length (m)
 * @property {number} [width] leaf width (default size*0.5; ignored by palmate)
 * @property {number} [count=7] leaf cards per tip
 * @property {import('./builder.js').ColorLike} [color=0x2f6b2a]
 * @property {import('./builder.js').ColorLike} [tipColor=0x5a9a3a]
 * @property {number} [spread=0.9] horizontal radius (m) over which cards scatter around the tip
 * @property {import('./leaf-atlas.js').AtlasRef} [atlas] textured cutout leaves (also settable as TreeParams.atlas)
 * @property {import('./crown.js').CrownParams} [cluster] replaces the leaf cards by one volumetric crown cluster per tip
 *   (see createCrownCluster); with this set size/count/spread are ignored
 */

/**
 * @typedef {object} TreeParams
 * @property {number} [height=12] trunk height (m)
 * @property {number} [trunkRadius=0.35] radius at breast height
 * @property {number} [trunkSides] radial segments of the trunk tube (default 11/7/5 by radius; branches keep the defaults)
 * @property {number} [lean=0.5] horizontal drift of the trunk top (m)
 * @property {number} [buttress=0] number of flared base fins (0 = none)
 * @property {number} [buttressHeight=2.5] fin height (m)
 * @property {number} [buttressReach=1.4] fin outward reach (m) at the ground
 * @property {number} [levels=3] branch generations after the trunk
 * @property {number} [branchCount=3] children per branch
 * @property {number} [crownStart=0.55] fraction of the trunk height where branches start
 * @property {number} [spread=0.8] branch angle (rad) away from its parent
 * @property {number} [lengthRatio=0.6] child length relative to the parent
 * @property {number} [crownLength] length of the first-level branches (default height*0.4)
 * @property {number} [upBias=0.25] pull branch directions toward +Y (0..1)
 * @property {boolean|{arms?:number, armLength?:number, fork?:boolean}} [candelabra=false]
 *   Cecropia style: bare straight trunk, few arms that leave nearly horizontal then turn upward,
 *   each ending in a big leaf cluster. Ignores levels/branchCount.
 * @property {{color: import('./builder.js').ColorLike, amount?: number}} [backTint] colour for leaf back faces
 * @property {import('./builder.js').ColorLike} [barkColor=0x6a5a48]
 * @property {import('./builder.js').ColorLike} [barkTipColor=0x4f5f35] colour of twigs
 * @property {import('./leaf-atlas.js').AtlasRef} [atlas] default atlas for leaves/clusters; bark tubes then sample the opaque 'solid'
 *   tile, so one atlas material (createFoliageMaterial) can render the whole tree
 * @property {TreeLeafParams} [leaf] default leaf cluster
 * @property {(b: MeshBuilder, tip: {x:number,y:number,z:number}, dir: THREE.Vector3, rng: () => number, wind: number) => void} [leafCluster]
 *   Custom cluster callback invoked once per tip with the builder at identity transform.
 *   Use `addLeaf(b, params, rng)` (leaf.js) or `b.vert/b.tri`; give leaves `wind0 >= wind`.
 */

/**
 * Recursive tube-branching tree with optional buttress fins or candelabra crown.
 * Origin at the trunk base. aWindWeight: bark = 0.8*(y/height)^2 (rigid trunk, swaying
 * crown), leaves wind..1 so that tips flutter most.
 * @param {import('./builder.js').RngLike} rngOrSeed
 * @param {TreeParams} [p]
 * @returns {THREE.BufferGeometry}
 */
export function createBranchingTree(rngOrSeed, p = {}) {
  const rng = toRng(rngOrSeed);
  const H = p.height ?? 12, R = p.trunkRadius ?? 0.35, lean = p.lean ?? 0.5;
  const bark = toColor(p.barkColor ?? 0x6a5a48), twig = toColor(p.barkTipColor ?? 0x4f5f35);
  const b = new MeshBuilder();
  const windAt = (q) => Math.min(1, 0.8 * Math.pow(Math.max(0, q.y) / H, 2));
  const leafP = { shape: 'oval', size: 0.8, count: 7, spread: 0.9, color: 0x2f6b2a, tipColor: 0x5a9a3a, atlas: p.atlas, ...(p.leaf || {}) };
  const useAtlas = !!(leafP.atlas || leafP.cluster);
  if (useAtlas) b.uvRemap = tileRect('solid');

  const tipLeaves = (tip, dir) => {
    const w = Math.min(0.95, windAt(tip) + 0.1);
    if (p.leafCluster) { p.leafCluster(b, tip, dir, rng, w); return; }
    if (leafP.cluster) {
      const k = leafP.cluster, r = k.radius ?? 1.2, o = r * 0.3;
      addCrownCluster(b, rng, { wind: w, ...k }, { x: tip.x + (dir ? dir.x * o : 0), y: tip.y + (dir ? dir.y * o : 0), z: tip.z + (dir ? dir.z * o : 0) });
      return;
    }
    for (let i = 0; i < leafP.count; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * leafP.spread;
      const x = tip.x + Math.cos(a) * r, z = tip.z + Math.sin(a) * r, y = tip.y + (rng() - 0.4) * leafP.spread * 0.5;
      const yaw = rng() * Math.PI * 2;
      b.withMatrix(frame(x, y, z, yaw, range(rng, -0.25, 0.45)), () =>
        addLeaf(b, {
          shape: leafP.shape, length: leafP.size, width: leafP.width ?? leafP.size * 0.5,
          segments: 2, color: leafP.color, tipColor: leafP.tipColor, curl: 0.2, wind0: w, wind1: Math.min(1, w + 0.3), atlas: leafP.atlas,
        }, rng));
    }
  };

  const tube = (pts, radii, sides) => addTube(b, pts, radii, { sides: sides ?? (radii[0] > 0.45 ? 11 : radii[0] > 0.12 ? 7 : 5), color0: bark, color1: twig, windFn: (q) => windAt(q) });

  // Trunk: gentle S-curve towards the crown, flared base.
  const dirA = rng() * Math.PI * 2;
  const top = new THREE.Vector3(Math.cos(dirA) * lean, H, Math.sin(dirA) * lean);
  const tsteps = Math.max(6, Math.round(H / 1.5));
  const trunkPts = [], trunkR = [];
  for (let i = 0; i <= tsteps; i++) {
    const t = i / tsteps;
    trunkPts.push({ x: top.x * t * t, y: H * t, z: top.z * t * t });
    const flare = 1 + (p.buttress ? 0.35 : 0.2) * Math.pow(Math.max(0, 1 - t * 5), 2);
    trunkR.push(R * flare * (1 - 0.45 * t));
  }
  tube(trunkPts, trunkR, p.trunkSides);

  // Buttress fins: curved triangular plates, double-sided cards.
  if (p.buttress) {
    const n = p.buttress, fh = p.buttressHeight ?? 2.5, reach = p.buttressReach ?? 1.4;
    const a0 = rng() * Math.PI * 2;
    const col = bark.clone().multiplyScalar(0.9);
    b.cardMode = true;
    for (let f = 0; f < n; f++) {
      const a = a0 + (f / n) * Math.PI * 2 + range(rng, -0.25, 0.25);
      const cx = Math.cos(a), cz = Math.sin(a);
      const fr = reach * range(rng, 0.7, 1.2), hh = fh * range(rng, 0.7, 1.2);
      const rows = 4;
      let prev = null;
      for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        // outer edge sweeps from (R+reach, 0) up to (R*0.8, hh) along a concave curve
        const out = R * 0.7 + fr * Math.pow(1 - t, 2.2), y = hh * t;
        const base = R * 0.7;
        const lo = b.vert(cx * base, y, cz * base, col, 0, t, 0);
        const hi = b.vert(cx * out, y, cz * out, col, 1, t, 0);
        if (prev) b.quad(prev.lo, prev.hi, hi, lo);
        prev = { lo, hi };
      }
    }
    b.cardMode = false;
  }

  if (p.candelabra) {
    const c = typeof p.candelabra === 'object' ? p.candelabra : {};
    const arms = c.arms ?? 6, len = c.armLength ?? H * 0.3;
    const a0 = rng() * Math.PI * 2;
    for (let i = 0; i < arms; i++) {
      const a = a0 + (i / arms) * Math.PI * 2 + range(rng, -0.25, 0.25);
      const cx = Math.cos(a), cz = Math.sin(a);
      const L = len * range(rng, 0.8, 1.15);
      const start = { x: top.x, y: H - range(rng, 0, H * 0.06), z: top.z };
      const pts = [start];
      const rad = [R * 0.42 * (1 - 0.45)];
      let el = range(rng, 0.25, 0.5); // elevation from horizontal
      let px = start.x, py = start.y, pz = start.z;
      const segs = 4;
      for (let s = 1; s <= segs; s++) {
        el += (1.35 - el) * (s / segs) * 0.55; // curve upward like a candelabrum
        px += cx * Math.cos(el) * L / segs; pz += cz * Math.cos(el) * L / segs; py += Math.sin(el) * L / segs;
        pts.push({ x: px, y: py, z: pz });
        rad.push(R * 0.25 * (1 - 0.55 * s / segs) + 0.01);
      }
      tube(pts, rad);
      const dir = new THREE.Vector3(cx * Math.cos(el), Math.sin(el), cz * Math.cos(el));
      tipLeaves(pts[segs], dir);
      if (c.fork) {
        const m = pts[segs - 1];
        tipLeaves({ x: m.x + cx * 0.4, y: m.y + 0.1, z: m.z + cz * 0.4 }, dir);
      }
    }
    return b.build({ backTint: p.backTint, mirrorCards: !useAtlas });
  }

  // Recursive crown.
  const levels = p.levels ?? 3, kids = p.branchCount ?? 3;
  const spreadA = p.spread ?? 0.8, ratio = p.lengthRatio ?? 0.6, up = p.upBias ?? 0.25;
  const q = new THREE.Quaternion(), axis = new THREE.Vector3(), perp = new THREE.Vector3(), d = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  /** @param {{x:number,y:number,z:number}} start @param {THREE.Vector3} dir */
  const grow = (start, dir, length, radius, level) => {
    const segs = 3;
    const pts = [{ x: start.x, y: start.y, z: start.z }];
    const rad = [radius];
    const cur = dir.clone();
    let x = start.x, y = start.y, z = start.z;
    for (let s = 1; s <= segs; s++) {
      cur.x += range(rng, -0.12, 0.12); cur.z += range(rng, -0.12, 0.12);
      cur.y += 0.05; // slight upward reach per segment
      cur.normalize();
      x += cur.x * length / segs; y += cur.y * length / segs; z += cur.z * length / segs;
      pts.push({ x, y, z });
      rad.push(radius * (1 - 0.6 * s / segs) + 0.006);
    }
    tube(pts, rad);
    if (level >= levels) { tipLeaves(pts[segs], cur); return; }
    const n = kids;
    for (let k = 0; k < n; k++) {
      const t = range(rng, 0.45, 1);
      const idx = Math.min(segs - 1, Math.floor(t * segs));
      const f = t * segs - idx;
      const a = pts[idx], c = pts[idx + 1];
      const origin = { x: a.x + (c.x - a.x) * f, y: a.y + (c.y - a.y) * f, z: a.z + (c.z - a.z) * f };
      perp.set(rng() - 0.5, 0, rng() - 0.5).normalize();
      axis.crossVectors(cur, perp).normalize();
      if (axis.lengthSq() < 0.5) axis.set(1, 0, 0);
      q.setFromAxisAngle(axis, spreadA * range(rng, 0.7, 1.3));
      d.copy(cur).applyQuaternion(q).lerp(UP, up).normalize();
      grow(origin, d.clone(), length * ratio * range(rng, 0.85, 1.1), radius * 0.6, level + 1);
    }
    if (rng() < 0.35) tipLeaves(pts[segs], cur); // occasional inner tuft
  };

  // Crown branches emerge from the upper trunk.
  const cs = p.crownStart ?? 0.55;
  const crownLen = p.crownLength ?? H * 0.4;
  const nCrown = Math.max(kids + 2, 4);
  for (let k = 0; k < nCrown; k++) {
    const t = cs + (1 - cs) * (k / nCrown + range(rng, 0, 0.1));
    const y = H * Math.min(1, t);
    const tt = y / H;
    const origin = { x: top.x * tt * tt, y, z: top.z * tt * tt };
    const a = (k / nCrown) * Math.PI * 2 * 2.4 + rng() * 0.6;
    const el = range(rng, 0.25, 0.8);
    d.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
    grow(origin, d.clone(), crownLen * range(rng, 0.7, 1.1) * (1 - 0.3 * (tt - cs)), R * 0.4 * (1 - 0.3 * (tt - cs)), 1);
  }
  // Leader: top of the trunk carries a tuft.
  tipLeaves(top, UP);
  return b.build({ backTint: p.backTint, mirrorCards: !useAtlas });
}
