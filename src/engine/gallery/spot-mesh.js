import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/rng.js';
import '../shaders/shared.js';
import { createLeafAtlas, createFoliageMaterial, tileRect, tileU, tileV } from '../flora-kit/index.js';
import { paint, box, cylinder, getGlowTexture } from './station-mesh.js';

/**
 * Biome-agnostic "observation spot" of an animal station: a small rustic stake with a binoculars emblem on worn
 * ground (where the visitor stands), the perch the animal sits on (procedural branch, trunk, stake, or a log and leaf
 * litter on the ground), and a soft attention cue (ground glow + halo behind the animal). Built once per station;
 * `update` is allocation-free.
 */

const BARK = [0x4a3a2c, 0x5a4634, 0x3b2f24];
const LEAF = [0x4a8a38, 0x5c9c42, 0x3a7030, 0x6aa84a];
const TRUNK = [0x8a7459, 0x7c6a53, 0x927e60, 0x6f5f4a];
const STAKE = 0x5b4330;
const PLANK = 0x8a6a46;
const DARK = 0x1c1712;
const _c = new THREE.Color();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Vertex colours: `colors[]` blended by a random factor per ring/vertex group. */
function paintVaried(g, colors, rng, spread = 0.25) {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    _c.set(colors[Math.floor(rng() * colors.length)]).multiplyScalar(1 - spread / 2 + spread * rng());
    a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Tapered, slightly lumpy tube along a curve (indexed; position/normal/color). */
function taperedTube(points, r0, r1, rng, seg = 8, steps = 12, noise = 0.16, colors = BARK, dark0 = 0) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(steps, false);
  const pos = [], col = [], idx = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    curve.getPointAt(u, p);
    const r = (r0 + (r1 - r0) * Math.pow(u, 0.85)) * (1 - noise / 2 + noise * rng());
    _c.set(colors[Math.floor(rng() * colors.length)]).multiplyScalar((0.85 + 0.3 * rng()) * (1 - dark0 * Math.max(0, 1 - u / 0.25)));
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a);
      const nx = frames.normals[i].x * cs + frames.binormals[i].x * sn;
      const ny = frames.normals[i].y * cs + frames.binormals[i].y * sn;
      const nz = frames.normals[i].z * cs + frames.binormals[i].z * sn;
      pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
      col.push(_c.r, _c.g, _c.b);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Flattened leaf clump (indexed sphere, vertex colours). */
function leafClump(x, y, z, r, rng) {
  const g = new THREE.SphereGeometry(1, 7, 5);
  g.scale(r, r * 0.55, r * 0.85);
  g.rotateY(rng() * Math.PI);
  g.translate(x, y, z);
  return paintVaried(g, LEAF, rng, 0.3);
}

let _atlas = null;
/** One small leaf atlas (engine flora-kit) shared by every station: leaf sprays and ground litter cards. */
function getAtlas() { return (_atlas ??= createLeafAtlas({ size: 512, seed: 11, anisotropy: 4 })); }

const LITTER = [0x7a5230, 0x8e6436, 0x65401f, 0x9c7a46, 0x5a4326];
const newCards = () => ({ pos: [], uv: [], col: [], idx: [] });
const _d = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3();

/** Cupped 3x2 strip leaf card: base at p, pointing along unit d, side vector sd (unit); cup / curl raise the edges / the tip. */
function addCard(buf, p, d, sd, L, W, tile, color, cup = 0, curl = 0) {
  const r = tileRect(tile);
  const base = buf.pos.length / 3;
  for (let t = 0; t < 2; t++) {
    for (let k = 0; k < 3; k++) {
      const sv = k / 2, lift = (k === 1 ? 0 : cup) + t * curl;
      buf.pos.push(p.x + d.x * L * t + sd.x * W * (sv - 0.5), p.y + d.y * L * t + sd.y * W * (sv - 0.5) + lift, p.z + d.z * L * t + sd.z * W * (sv - 0.5));
      buf.uv.push(tileU(r, sv), tileV(r, t));
      buf.col.push(color.r, color.g, color.b);
    }
  }
  buf.idx.push(base, base + 1, base + 4, base, base + 4, base + 3, base + 1, base + 2, base + 5, base + 1, base + 5, base + 4);
}

/** A small spray of n leaves fanning out from p around the direction dir. */
function leafSpray(buf, p, dir, rng, n, size) {
  for (let i = 0; i < n; i++) {
    _d.set(dir.x + (rng() - 0.5) * 1.3, dir.y + (rng() - 0.35) * 0.9, dir.z + (rng() - 0.5) * 1.3).normalize();
    _s.crossVectors(_d, _a.set((rng() - 0.5) * 0.6, 1, (rng() - 0.5) * 0.6)).normalize();
    const L = size * (0.8 + 0.5 * rng());
    _c.set(LEAF[Math.floor(rng() * LEAF.length)]).multiplyScalar(1.05 + 0.4 * rng());
    addCard(buf, p, _d, _s, L, L * 0.62, rng() < 0.7 ? 'ovalB' : 'oval', _c);
  }
}

/** Small curled leaf-litter cards scattered on the ground around (cx, cz), never inside foot. */
function scatterLitter(buf, rng, surfaceAt, cx, cz, R, count, foot) {
  const cs = Math.cos(foot.yaw), sn = Math.sin(foot.yaw);
  for (let i = 0, k = 0; i < count && k < 600; k++) {
    const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * R;
    const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    const dx = x - foot.x, dz = z - foot.z;
    if (Math.abs(dx * cs - dz * sn) < foot.hx && Math.abs(dx * sn + dz * cs) < foot.hz) continue;
    i++;
    const yaw = rng() * Math.PI * 2;
    _d.set(Math.sin(yaw), 0, Math.cos(yaw));
    _s.set(_d.z, 0, -_d.x);
    const twig = rng() < 0.12;
    const L = twig ? 0.18 + 0.1 * rng() : 0.07 + 0.07 * rng();
    _c.set(LITTER[Math.floor(rng() * LITTER.length)]).multiplyScalar(0.8 + 0.4 * rng());
    _a.set(x, surfaceAt(x, z) + 0.012, z);
    addCard(buf, _a, _d, _s, L, twig ? L * 0.5 : L * 0.55, twig ? 'twig' : (rng() < 0.5 ? 'oval' : 'ovalB'), _c, twig ? 0 : 0.012 + 0.01 * rng(), twig ? 0 : 0.01 + 0.025 * rng());
  }
}

function cardsMesh(buf, material) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(buf.col, 3));
  g.setIndex(buf.idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

const _tex = {};
/** Soft canvas textures shared by every station. */
function getTexture(name) {
  if (_tex[name]) return _tex[name];
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rng = mulberry32(name.length * 977);
  if (name === 'ring') {
    const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,226,160,0.10)');
    grd.addColorStop(0.55, 'rgba(255,226,160,0.30)');
    grd.addColorStop(0.78, 'rgba(255,226,160,0.55)');
    grd.addColorStop(0.9, 'rgba(255,226,160,0.12)');
    grd.addColorStop(1, 'rgba(255,226,160,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
  } else {
    // 'worn' (bare trodden earth) and 'litter' (dry leaves): speckles inside a soft round mask.
    const pal = name === 'worn' ? ['#4a3a2a', '#5a4833', '#3b2e21', '#6a5a42'] : ['#6e4a26', '#8a5e2e', '#5a3c1e', '#9a7440', '#4a3a22'];
    const n = name === 'worn' ? 1100 : 380;
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * S * 0.46;
      g.save();
      g.translate(S / 2 + Math.cos(a) * rr, S / 2 + Math.sin(a) * rr);
      g.rotate(rng() * Math.PI);
      g.fillStyle = pal[Math.floor(rng() * pal.length)];
      g.globalAlpha = 0.55 + 0.4 * rng();
      if (name === 'worn') g.fillRect(-2, -1.5, 2 + rng() * 4, 1.5 + rng() * 2.5);
      else { g.beginPath(); g.ellipse(0, 0, 4 + rng() * 7, 2 + rng() * 3.5, 0, 0, Math.PI * 2); g.fill(); }
      g.restore();
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-in';
    const mask = g.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S / 2);
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mask;
    g.fillRect(0, 0, S, S);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _tex[name] = tex;
  return tex;
}

/** Decal draped over the terrain (a grid following `groundAt`, 3 cm above it), so it lies flush on slopes. */
function groundDecal(map, radius, groundAt, x, z, material, grid = 14) {
  const n = grid + 1;
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const u = i / grid, v = j / grid, k = j * n + i;
      const px = x + (u * 2 - 1) * radius, pz = z + (v * 2 - 1) * radius;
      pos[k * 3] = px; pos[k * 3 + 1] = groundAt(px, pz) + 0.03; pos[k * 3 + 2] = pz;
      uv[k * 2] = u; uv[k * 2 + 1] = 1 - v;
    }
  }
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      const a = j * n + i;
      idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.renderOrder = 1;
  m.frustumCulled = false;
  return m;
}

/** Stake + plank with binoculars emblem + stones, in local space (+Z = toward the visitor). */
function buildMarkerGeometry(rng) {
  const parts = [];
  parts.push(cylinder(0.075, 0.055, 1.25, 0, 0.6, 0, STAKE, 8));
  parts.push(box(0.2, 0.05, 0.2, 0, 1.25, 0, DARK, 0, 0.0));
  parts.push(box(0.46, 0.3, 0.035, 0, 0.88, 0.075, PLANK));
  parts.push(box(0.5, 0.03, 0.05, 0, 1.04, 0.07, STAKE));
  // Binoculars emblem: two barrels, a bridge and eyecups, seen from the front.
  for (const sx of [-1, 1]) {
    const barrel = new THREE.CylinderGeometry(0.052, 0.062, 0.1, 10);
    barrel.rotateX(Math.PI / 2);
    barrel.translate(sx * 0.075, 0.88, 0.125);
    parts.push(paint(barrel, DARK));
    const lens = new THREE.CylinderGeometry(0.036, 0.036, 0.012, 10);
    lens.rotateX(Math.PI / 2);
    lens.translate(sx * 0.075, 0.88, 0.178);
    parts.push(paint(lens, 0x6e8c92));
  }
  parts.push(box(0.07, 0.04, 0.05, 0, 0.9, 0.115, DARK));
  // Two half-buried stones at the foot.
  for (const [x, z, r] of [[0.34, 0.12, 0.13], [-0.3, -0.05, 0.1]]) {
    const g = new THREE.SphereGeometry(1, 7, 5);
    g.scale(r * 1.3, r * 0.7, r);
    g.rotateY(rng() * 3);
    g.translate(x, r * 0.25, z);
    parts.push(paintVaried(g, [0x6b665c, 0x58544c, 0x7a7466], rng, 0.2));
  }
  const geo = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return geo;
}

/**
 * Builds the whole animal station: spot marker, perch, animal and cue.
 * @param {import('./placement.js').Station} st station of kind 'animal'
 * @param {{object: THREE.Object3D, height: number, length?: number, perch?: string, displayScale?: number,
 *   update?: (dt:number, t:number, cam:object) => void, dispose?: () => void}} animal
 * @param {(x:number, z:number) => number} groundAt analytic ground height
 * @param {(x:number, z:number) => number} [surfaceAt] height of the rendered ground mesh (ground animals rest on it)
 */
export function buildAnimalStation(st, animal, groundAt, surfaceAt = groundAt) {
  const rng = mulberry32(Math.floor((st.x * 31 + st.z * 17) * 100) + st.index * 977);
  const a = st.animal;
  // Minimum on-screen size so the animal reads from the spot: 0.4 m for perched animals, 1.4 m long on the ground.
  const ground = (animal.perch ?? a.perch) === 'ground';
  const dim = Math.max(ground ? (animal.length ?? 0.2) : Math.max(animal.height ?? 0.2, animal.length ?? 0.2), 0.01);
  const scale = Math.max(animal.displayScale ?? 1, (ground ? 1.4 : 0.4) / dim);
  const root = new THREE.Group();
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };

  // --- Spot marker (faces the visitor's standing place).
  const gy = groundAt(st.spot.x, st.spot.z);
  const marker = new THREE.Group();
  marker.position.set(st.spot.x, gy, st.spot.z);
  marker.rotation.y = Math.atan2(st.view.x - st.spot.x, st.view.z - st.spot.z);
  const markerGeo = track(buildMarkerGeometry(rng));
  const woodMat = track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 }));
  const markerMesh = new THREE.Mesh(markerGeo, woodMat);
  markerMesh.castShadow = true;
  marker.add(markerMesh);
  marker.rotation.z = 0;
  root.add(marker);

  const wornMat = track(new THREE.MeshBasicMaterial({ map: getTexture('worn'), transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  root.add(track(groundDecal(null, 1.25, groundAt, st.spot.x, st.spot.z, wornMat)));

  // Attention cue on the ground: a soft glowing ring around the spot (no beam).
  const ringMat = track(new THREE.MeshBasicMaterial({ map: getTexture('ring'), color: 0xffe2a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.5, fog: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const ring = track(groundDecal(null, 1.0, groundAt, st.spot.x, st.spot.z, ringMat));
  ring.position.y += 0.015;
  ring.renderOrder = 2;
  root.add(ring);

  // --- The animal (placed first: the perch / ground dressing is built around its measured size).
  const gAnimal = groundAt(a.x, a.z);
  const perchType = animal.perch ?? a.perch;
  const h = perchType === 'ground' ? 0 : a.perchHeight;
  const topY = gAnimal + h; // world height of the contact point
  const dirBack = { x: a.back.x - a.x, z: a.back.z - a.z };
  const bl = Math.hypot(dirBack.x, dirBack.z) || 1;
  dirBack.x /= bl; dirBack.z /= bl;
  const parts = [];
  const yaw = perchType === 'trunk' ? Math.atan2(-dirBack.x, -dirBack.z) : a.yaw;
  const px = a.x, pz = a.z;

  const obj = animal.object;
  obj.rotation.order = 'YXZ';
  obj.position.set(px, perchType === 'ground' ? gAnimal : topY, pz);
  obj.scale.multiplyScalar(scale);
  root.add(obj);
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(obj);
  const ext = ground ? Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) : Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z);
  const need = ground ? 1.5 : 0.45;
  // Fit by the measured size (declared dimensions can differ from the geometry): grow until the minimum is met.
  if (ext > 0 && ext < need) obj.scale.multiplyScalar(need / ext);
  obj.rotation.set(0, 0, 0);
  obj.updateMatrixWorld(true);
  const local = new THREE.Box3().setFromObject(obj, true); // footprint with yaw 0 (world frame = animal frame)
  const lc = local.getCenter(new THREE.Vector3()).sub(obj.position);
  const hx = (local.max.x - local.min.x) / 2, hz = (local.max.z - local.min.z) / 2;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const toWorld = (lx, lz, out) => { out.x = px + lx * cy + lz * sy; out.z = pz - lx * sy + lz * cy; return out; };
  const _w = { x: 0, z: 0 };
  obj.rotation.y = yaw;
  if (perchType === 'ground') {
    // Lie flat: follow the slope under the body (pitch along its axis, roll across it) so the belly rests on the ground.
    const gAt = (lx, lz) => { toWorld(lx, lz, _w); return surfaceAt(_w.x, _w.z); };
    const gF = gAt(lc.x, lc.z + hz * 0.8), gB = gAt(lc.x, lc.z - hz * 0.8), gR = gAt(lc.x + hx * 0.8, lc.z), gL = gAt(lc.x - hx * 0.8, lc.z);
    const clampA = (v) => Math.max(-0.3, Math.min(0.3, v));
    obj.rotation.x = clampA(-Math.atan2(gF - gB, hz * 1.6));
    obj.rotation.z = clampA(Math.atan2(gR - gL, hx * 1.6));
    // Lowest point (feet / belly) on the highest ground under the body: it may hover a little, never sinks.
    const minRel = local.min.y - obj.position.y, sx = -Math.sin(obj.rotation.x), sz = Math.sin(obj.rotation.z);
    let y = -Infinity;
    for (const fz of [-0.8, -0.4, 0, 0.4, 0.8]) {
      for (const fx of [-0.8, 0, 0.8]) {
        const lx = lc.x + hx * fx, lz = lc.z + hz * fz;
        y = Math.max(y, gAt(lx, lz) - minRel - (sx * lz + sz * lx));
      }
    }
    obj.position.y = y + 0.004;
  }
  obj.updateMatrixWorld(true);
  // Oriented footprint (world) used to keep the leaf litter and the log off the body.
  const foot = { yaw, hx: hx + 0.22, hz: hz + 0.22, ...toWorld(lc.x, lc.z, { x: 0, z: 0 }) };

  // --- Perch.
  const cards = newCards();
  if (perchType === 'branch') {
    // A lateral branch growing out of a real trunk: it starts inside the trunk and tapers outward with a slight upward curve.
    const R0 = 0.26, R1 = 0.15, tx = a.back.x, tz = a.back.z;
    const gT = groundAt(tx, tz);
    const hX = -dirBack.x, hZ = -dirBack.z; // trunk -> animal
    const sideX = -hZ, sideZ = hX;
    const trunkTop = gT + 13; // runs on up into the canopy (out of frame)
    parts.push(taperedTube([
      new THREE.Vector3(tx, gT - 0.4, tz), new THREE.Vector3(tx + sideX * 0.03, gT + 3, tz + sideZ * 0.03),
      new THREE.Vector3(tx - sideX * 0.04, gT + 7, tz - sideZ * 0.04), new THREE.Vector3(tx, trunkTop, tz),
    ], R0, R1, rng, 12, 16, 0.1, TRUNK));
    // Buttress roots flaring into the ground (away from the animal's side).
    for (let k = 0; k < 4; k++) {
      const ang = Math.atan2(hZ, hX) + Math.PI * (0.55 + 0.3 * k) + (rng() - 0.5) * 0.3;
      const ox = Math.cos(ang), oz = Math.sin(ang), len = 0.5 + rng() * 0.3;
      const gE = groundAt(tx + ox * len, tz + oz * len);
      parts.push(taperedTube([new THREE.Vector3(tx + ox * 0.05, gT + 0.6, tz + oz * 0.05), new THREE.Vector3(tx + ox * len * 0.5, gT + 0.22, tz + oz * len * 0.5),
        new THREE.Vector3(tx + ox * len, gE - 0.04, tz + oz * len)], 0.1, 0.035, rng, 6, 6, 0.1, TRUNK));
    }
    // The branch: 7 cm at the trunk (darker where it emerges) tapering to 2 cm, a gentle upward S-curve under the animal's feet.
    const dAnimal = Math.hypot(px - tx, pz - tz);
    const r0 = 0.07, r1 = 0.02, tipLen = 0.5;
    const along = (dd, y, lat = 0) => new THREE.Vector3(tx + hX * dd + sideX * lat, y, tz + hZ * dd + sideZ * lat);
    let rB = 0.034, branchPts, curve;
    for (let it = 0; it < 3; it++) {
      const feetY = topY - rB * 0.97;
      branchPts = [along(0.03, feetY - 0.32), along(dAnimal * 0.4, feetY - 0.17, 0.06), along(dAnimal * 0.75, feetY - 0.05, -0.04), along(dAnimal, feetY, 0), along(dAnimal + tipLen, feetY + 0.13, 0.05)];
      curve = new THREE.CatmullRomCurve3(branchPts);
      let best = 0, bd = Infinity;
      for (let q = 0; q <= 200; q++) { curve.getPointAt(q / 200, _a); const dd = _a.distanceToSquared(branchPts[3]); if (dd < bd) { bd = dd; best = q / 200; } }
      rB = r0 + (r1 - r0) * Math.pow(best, 0.85);
    }
    parts.push(taperedTube(branchPts, r0, r1, rng, 8, 24, 0.06, TRUNK, 0.45));
    // Forks: two side twigs (one rising on each side) and one beyond the animal, each ending in a leaf spray.
    const sprayDir = { x: 0, y: 0.5, z: 0 };
    const forks = [[0.3, 1, 0.36, 0.3, 0.2], [0.52, -1, 0.34, 0.26, 0.18], [0.97, 1, 0.3, 0.28, 0.2]];
    for (const [u, sg, len, rise, sz] of forks) {
      const p0 = curve.getPointAt(u);
      const ux = hX * 0.7 + sideX * sg * 0.7, uz = hZ * 0.7 + sideZ * sg * 0.7;
      const e = new THREE.Vector3(p0.x + ux * len, p0.y + rise, p0.z + uz * len);
      parts.push(taperedTube([p0.clone(), new THREE.Vector3(p0.x + ux * len * 0.5, p0.y + rise * 0.35, p0.z + uz * len * 0.5), e], 0.016, 0.006, rng, 5, 6, 0.1, TRUNK));
      sprayDir.x = ux; sprayDir.z = uz;
      leafSpray(cards, e, sprayDir, rng, 9, sz);
    }
    const tip = curve.getPointAt(1);
    sprayDir.x = hX; sprayDir.z = hZ;
    leafSpray(cards, tip, sprayDir, rng, 7, 0.16);
  } else if (perchType === 'water') {
    const gb = groundAt(a.back.x, a.back.z);
    const topTrunk = Math.max(topY, gb) + 0.9;
    const lean = 0.25 + rng() * 0.2;
    const sideX = -dirBack.z, sideZ = dirBack.x;
    parts.push(taperedTube([
      new THREE.Vector3(a.back.x, gb - 0.25, a.back.z),
      new THREE.Vector3(a.back.x + sideX * 0.05, gb + (topTrunk - gb) * 0.35, a.back.z + sideZ * 0.05),
      new THREE.Vector3(a.back.x + sideX * lean * 0.5 + dirBack.x * 0.1, gb + (topTrunk - gb) * 0.7, a.back.z + sideZ * lean * 0.5 + dirBack.z * 0.1),
      new THREE.Vector3(a.back.x + sideX * lean, topTrunk, a.back.z + sideZ * lean),
    ], 0.075, 0.05, rng, 8, 10));
    // Arm: from the trunk out and slightly up to the animal, then a short tip beyond it.
    const r = 0.05;
    const armY = topY - r;
    const t0 = new THREE.Vector3(a.back.x, armY - 0.6, a.back.z);
    const t1 = new THREE.Vector3(a.back.x - dirBack.x * 0.45, armY - 0.28, a.back.z - dirBack.z * 0.45);
    const t2 = new THREE.Vector3(a.x, armY, a.z);
    const t3 = new THREE.Vector3(a.x - dirBack.x * 0.45 + sideX * 0.08, armY + 0.1, a.z - dirBack.z * 0.45 + sideZ * 0.08);
    parts.push(taperedTube([t0, t1, t2, t3], 0.085, 0.03, rng, 8, 14));
  } else if (perchType === 'trunk') {
    // Animal clings to a thick trunk: axis a little behind it, contact point on the surface, facing outward.
    const R = 0.3;
    const ax = a.x + dirBack.x * R, az = a.z + dirBack.z * R;
    const gb = groundAt(ax, az);
    parts.push(taperedTube([
      new THREE.Vector3(ax, gb - 0.3, az), new THREE.Vector3(ax + 0.03, gb + 2, az), new THREE.Vector3(ax - 0.04, gb + 4.2, az + 0.03),
      new THREE.Vector3(ax, gb + 6.5, az),
    ], R * 1.15, R * 0.55, rng, 12, 12));
    parts.push(taperedTube([new THREE.Vector3(ax, gb + 3.3, az), new THREE.Vector3(ax + 0.5, gb + 3.7, az + 0.1), new THREE.Vector3(ax + 0.95, gb + 3.8, az + 0.15)], 0.05, 0.015, rng, 6, 6));
    parts.push(leafClump(ax + 0.9, gb + 3.85, az + 0.15, 0.3, rng));
  } else {
    // Ground: leaf litter draped on the terrain (clear of the body) and a low log lying behind the animal, touching the ground.
    const R = 1.6;
    scatterLitter(cards, rng, surfaceAt, px, pz, R, 55, foot);
    // Log parallel-ish to the body, on the side away from the visitor, beyond the footprint.
    const ex = { x: cy, z: -sy }, ez = { x: sy, z: cy }; // local X / Z axes in world
    const wx = -st.facing.x, wz = -st.facing.z;
    const support = Math.abs(wx * ex.x + wz * ex.z) * foot.hx + Math.abs(wx * ez.x + wz * ez.z) * foot.hz;
    const rl = 0.16, off = support + rl + 0.08;
    const lcx = foot.x + wx * off, lcz = foot.z + wz * off;
    const ang = yaw + 0.2, dx = Math.sin(ang), dz = Math.cos(ang), L = 1.6;
    const e1 = { x: lcx + dx * L / 2, z: lcz + dz * L / 2 }, e2 = { x: lcx - dx * L / 2, z: lcz - dz * L / 2 };
    const g1 = surfaceAt(e1.x, e1.z), g2 = surfaceAt(e2.x, e2.z), gm = surfaceAt(lcx, lcz);
    const y1 = g1 + rl * 0.7, y2 = g2 + rl * 0.7;
    const lift = Math.max(0, gm + rl * 0.7 - (y1 + y2) / 2);
    const v1 = new THREE.Vector3(e1.x, y1 + lift, e1.z), v2 = new THREE.Vector3(e2.x, y2 + lift, e2.z);
    const axis = v1.clone().sub(v2), len = axis.length();
    const g = new THREE.CylinderGeometry(rl * 0.95, rl, len, 9);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()));
    g.translate((v1.x + v2.x) / 2, (v1.y + v2.y) / 2, (v1.z + v2.z) / 2);
    parts.push(paintVaried(g, BARK, rng, 0.25));
  }

  if (cards.idx.length) {
    const fm = track(createFoliageMaterial({ atlas: getAtlas(), alphaTest: 0.4, translucency: 0.9 }));
    const cm = cardsMesh(cards, fm);
    track(cm.geometry);
    root.add(cm);
  }
  if (parts.length) {
    const perchGeo = track(mergeGeometries(parts));
    parts.forEach((g) => g.dispose());
    const perchMesh = new THREE.Mesh(perchGeo, track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })));
    perchMesh.castShadow = true;
    perchMesh.receiveShadow = true;
    root.add(perchMesh);
  }

  console.info('[gallery] animal', st.bird.model, 'scale', +obj.scale.x.toFixed(2), 'extent', +ext.toFixed(2), 'footprint', +(hx * 2).toFixed(2), +(hz * 2).toFixed(2), 'minY', +(local.min.y - obj.position.y).toFixed(3), 'at', +a.x.toFixed(1), +a.z.toFixed(1), 'y', +obj.position.y.toFixed(2));
  const bodyH = (animal.height ?? 0.2) * scale;
  const bodyL = (animal.length ?? animal.height ?? 0.2) * scale;
  st.centerY = obj.position.y + bodyH * 0.5;

  // Halo behind the animal (away from the visitor, depth-tested: it never tints the animal itself).
  const size = Math.max(bodyH, bodyL, 0.35);
  const haloMat = track(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xffe2a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0.2 }));
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(size * 3.2, size * 3.2, 1);
  halo.position.set(px - st.facing.x * (size * 0.6 + 0.3), obj.position.y + bodyH * 0.5, pz - st.facing.z * (size * 0.6 + 0.3));
  halo.renderOrder = 3;
  root.add(halo);

  let seen = false;
  let lastCam = 0;
  const phase = st.index * 1.7;
  return {
    root,
    object: obj,
    setSeen(v) { seen = v; },
    /** Per frame: animal animation (when within range) and the pulsing, distance-faded cue. */
    update(dt, t, cam) {
      const dx = cam.x - px, dz = cam.z - pz;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d < 60) animal.update?.(dt, t, cam);
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.5 + phase);
      const near = smooth(3, 9, d); // the halo is a far cue; up close the animal speaks for itself
      haloMat.opacity = (seen ? 0.04 : 0.1 + 0.14 * pulse) * near;
      ringMat.opacity = seen ? 0.06 : 0.16 + 0.16 * pulse;
      lastCam = d;
    },
    get distance() { return lastCam; },
    dispose() {
      root.remove(obj);
      animal.dispose?.();
      for (const o of disposables) o.dispose?.();
    },
  };
}
