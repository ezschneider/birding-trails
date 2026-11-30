import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../util/rng.js';
import { paint, box, cylinder, getGlowTexture } from './station-mesh.js';

/**
 * Biome-agnostic "observation spot" of an animal station: a small rustic stake with a binoculars emblem on worn
 * ground (where the visitor stands), the perch the animal sits on (procedural branch, trunk, stake, or a log and leaf
 * litter on the ground), and a soft attention cue (ground glow + halo behind the animal). Built once per station;
 * `update` is allocation-free.
 */

const BARK = [0x4a3a2c, 0x5a4634, 0x3b2f24];
const LEAF = [0x4a8a38, 0x5c9c42, 0x3a7030, 0x6aa84a];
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
function taperedTube(points, r0, r1, rng, seg = 8, steps = 12) {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(steps, false);
  const pos = [], col = [], idx = [];
  const p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    curve.getPointAt(u, p);
    const r = (r0 + (r1 - r0) * Math.pow(u, 0.85)) * (0.92 + 0.16 * rng());
    _c.set(BARK[Math.floor(rng() * BARK.length)]).multiplyScalar(0.85 + 0.3 * rng());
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

/** Flat decal lying on the ground, following the highest terrain point under it so it never sinks. */
function groundDecal(map, radius, groundAt, x, z, material) {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  let y = -Infinity;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    y = Math.max(y, groundAt(x + Math.cos(a) * radius * 0.7, z + Math.sin(a) * radius * 0.7));
  }
  y = Math.max(y, groundAt(x, z));
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y + 0.03, z);
  m.renderOrder = 1;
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
 * @param {(x:number, z:number) => number} groundAt
 */
export function buildAnimalStation(st, animal, groundAt) {
  const rng = mulberry32(Math.floor((st.x * 31 + st.z * 17) * 100) + st.index * 977);
  const a = st.animal;
  // Never smaller than ~34 cm on screen-relevant size: small birds must read from the walkway.
  const dim = Math.max(animal.height ?? 0.2, animal.length ?? 0.2, 0.01);
  const scale = Math.max(animal.displayScale ?? 1, 0.34 / dim);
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

  // --- Perch.
  const gAnimal = groundAt(a.x, a.z);
  const perchType = animal.perch ?? a.perch;
  const h = perchType === 'ground' ? 0 : a.perchHeight;
  const topY = gAnimal + h; // world height of the contact point
  const dirBack = { x: a.back.x - a.x, z: a.back.z - a.z };
  const bl = Math.hypot(dirBack.x, dirBack.z) || 1;
  dirBack.x /= bl; dirBack.z /= bl;
  const parts = [];
  let yaw = a.yaw;
  let px = a.x, pz = a.z;

  if (perchType === 'branch' || perchType === 'water') {
    const gb = groundAt(a.back.x, a.back.z);
    const topTrunk = Math.max(topY, gb) + (perchType === 'water' ? 0.9 : 1.15);
    const lean = 0.25 + rng() * 0.2;
    const sideX = -dirBack.z, sideZ = dirBack.x;
    parts.push(taperedTube([
      new THREE.Vector3(a.back.x, gb - 0.25, a.back.z),
      new THREE.Vector3(a.back.x + sideX * 0.05, gb + (topTrunk - gb) * 0.35, a.back.z + sideZ * 0.05),
      new THREE.Vector3(a.back.x + sideX * lean * 0.5 + dirBack.x * 0.1, gb + (topTrunk - gb) * 0.7, a.back.z + sideZ * lean * 0.5 + dirBack.z * 0.1),
      new THREE.Vector3(a.back.x + sideX * lean, topTrunk, a.back.z + sideZ * lean),
    ], perchType === 'water' ? 0.075 : 0.13, 0.035, rng, 8, 10));
    // Arm: from the trunk out and slightly up to the animal, then a short tip beyond it.
    const r = 0.042;
    const armY = topY - r;
    const t0 = new THREE.Vector3(a.back.x, armY - 0.5 - (perchType === 'water' ? 0.1 : 0.2), a.back.z);
    const t1 = new THREE.Vector3(a.back.x - dirBack.x * 0.45, armY - 0.28, a.back.z - dirBack.z * 0.45);
    const t2 = new THREE.Vector3(a.x, armY, a.z);
    const t3 = new THREE.Vector3(a.x - dirBack.x * 0.45 + sideX * 0.08, armY + 0.1, a.z - dirBack.z * 0.45 + sideZ * 0.08);
    parts.push(taperedTube([t0, t1, t2, t3], 0.065, 0.022, rng, 7, 14));
    // A couple of twigs and leaf clumps keep it from reading as a bare pole (nothing on the animal's line of sight).
    const twigY = armY - 0.02;
    parts.push(taperedTube([new THREE.Vector3(a.x + dirBack.x * 0.5, twigY - 0.1, a.z + dirBack.z * 0.5),
      new THREE.Vector3(a.x + dirBack.x * 0.6 + sideX * 0.25, twigY + 0.15, a.z + dirBack.z * 0.6 + sideZ * 0.25),
      new THREE.Vector3(a.x + dirBack.x * 0.7 + sideX * 0.55, twigY + 0.3, a.z + dirBack.z * 0.7 + sideZ * 0.55)], 0.022, 0.008, rng, 5, 5));
    for (let i = 0; i < 7; i++) {
      const k = i / 6;
      parts.push(leafClump(a.back.x + sideX * (lean + (rng() - 0.5) * 1.3) + dirBack.x * (rng() - 0.5) * 0.6,
        topTrunk + (rng() - 0.3) * 0.5 - k * 0.5, a.back.z + sideZ * (lean + (rng() - 0.5) * 1.3) + dirBack.z * (rng() - 0.5) * 0.6, 0.26 + rng() * 0.2, rng));
    }
    parts.push(leafClump(a.x + dirBack.x * 0.75 + sideX * 0.5, twigY + 0.34, a.z + dirBack.z * 0.75 + sideZ * 0.5, 0.2, rng));
  } else if (perchType === 'trunk') {
    // Animal clings to a thick trunk: axis a little behind it, contact point on the surface, facing outward.
    const R = 0.3;
    const ax = a.x + dirBack.x * R, az = a.z + dirBack.z * R;
    const gb = groundAt(ax, az);
    parts.push(taperedTube([
      new THREE.Vector3(ax, gb - 0.3, az), new THREE.Vector3(ax + 0.03, gb + 2, az), new THREE.Vector3(ax - 0.04, gb + 4.2, az + 0.03),
      new THREE.Vector3(ax, gb + 6.5, az),
    ], R * 1.15, R * 0.55, rng, 12, 12));
    // The cling spot lies on the trunk's surface, which is a little lower where it tapers: nudge in with the taper.
    yaw = Math.atan2(-dirBack.x, -dirBack.z);
    parts.push(taperedTube([new THREE.Vector3(ax, gb + 3.3, az), new THREE.Vector3(ax + 0.5, gb + 3.7, az + 0.1), new THREE.Vector3(ax + 0.95, gb + 3.8, az + 0.15)], 0.05, 0.015, rng, 6, 6));
    parts.push(leafClump(ax + 0.9, gb + 3.85, az + 0.15, 0.3, rng));
  } else {
    // Ground: a low log beside the animal, plus leaf litter and a faint sunfleck underneath.
    const sx = -dirBack.z * a.side, sz = dirBack.x * a.side;
    const logX = a.x + dirBack.x * 0.55 + sx * 0.95, logZ = a.z + dirBack.z * 0.55 + sz * 0.95;
    const L = 1.5;
    const g = new THREE.CylinderGeometry(0.15, 0.17, L, 9);
    g.rotateZ(Math.PI / 2);
    g.rotateY(Math.atan2(dirBack.x, dirBack.z) + 0.2);
    g.translate(logX, groundAt(logX, logZ) + 0.1, logZ);
    parts.push(paintVaried(g, BARK, rng, 0.25));
    const litterMat = track(new THREE.MeshBasicMaterial({ map: getTexture('litter'), transparent: true, depthWrite: false, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    root.add(track(groundDecal(null, 1.5, groundAt, a.x, a.z, litterMat)));
    const flekMat = track(new THREE.MeshBasicMaterial({ map: getGlowTexture(), color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.12, fog: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const fleck = track(groundDecal(null, 1.7, groundAt, a.x, a.z, flekMat));
    fleck.position.y += 0.02;
    fleck.renderOrder = 2;
    root.add(fleck);
  }

  if (parts.length) {
    const perchGeo = track(mergeGeometries(parts));
    parts.forEach((g) => g.dispose());
    const perchMesh = new THREE.Mesh(perchGeo, track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })));
    perchMesh.castShadow = true;
    perchMesh.receiveShadow = true;
    root.add(perchMesh);
  }

  // --- The animal.
  const obj = animal.object;
  obj.position.set(px, perchType === 'ground' ? gAnimal : topY, pz);
  obj.rotation.y = yaw;
  obj.scale.multiplyScalar(scale);
  root.add(obj);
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
