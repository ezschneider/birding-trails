import * as THREE from 'three';
import { loft, blob, merge, smooth, hash3, col } from './loft.js';
import { featherTexture } from './textures.js';
import { createFaunaMaterial } from './material.js';

/**
 * @typedef {object} PasserineColors  sRGB hex strings or numbers
 * @property {string|number} head crown, face and cheeks
 * @property {string|number} headDark crown flecks / lores / chin
 * @property {string|number} collar nape and collar
 * @property {string|number} mantle upper back
 * @property {string|number} rump
 * @property {string|number} breast front of the underparts
 * @property {string|number} belly rear underparts
 * @property {string|number} flank sides (blends between mantle and underparts)
 * @property {string|number} vent under the tail
 * @property {string|number} wing coverts
 * @property {string|number} wingEdge outer feather edges
 * @property {string|number} tail
 * @property {string|number} tailEdge
 * @property {string|number} beak
 * @property {string|number} leg
 * @property {string|number} eyeRing
 */

/**
 * @typedef {object} PasserineParams
 * @property {number} [size=1] uniform scale
 * @property {number} [posture=38] body axis above horizontal, degrees (higher = more upright)
 * @property {{length:number,width:number,depth:number}} [body] metres
 * @property {{radius:number,beakLength:number,beakDepth:number,beakWidth:number,beakStart?:number,segments?:number}} [head] metres; beakStart = arc fraction (0..1) of the head where the beak colour begins (default 0.665)
 * @property {{length:number,width:number,lift:number,thickness?:number,profile?:number[][]}} [tail] thickness = camber/feather depth in metres; profile = [[u, widthFactor, thicknessFactor], ...] along the tail; lift in degrees above the body line
 * @property {{length:number,width:number,thickness:number}} [wing]
 * @property {number} [legHeight=0.04] body centre height above the perch
 * @property {number} [sheen=0] 0..1 soft sheen for iridescent plumage
 * @property {number} [roughness=0.7]
 * @property {number} [featherScale=1] feather texture density
 * @property {number} [featherContrast=0.22] feather texture contrast (lower = smoother)
 * @property {PasserineColors} [colors]
 * @property {boolean} [collarFront=true] collar colour also on the throat/upper breast
 * @property {number} [backShift=0] raises (positive) the line where the mantle colour gives way to the underparts, leaving more flank visible
 * @property {{color:string|number,z0:number,z1:number,height:number,y?:number}} [mask] dark eye-stripe ribbon on both sides of the head
 *   (z0..z1 along the head from the neck pivot, `height` = half height, `y` = height of the stripe; all in head units of a 0.0155 radius head)
 * @property {{color:string|number,t0:number,t1:number}[]} [bands] ventral colour bands across the torso (t = 0 rear .. 1 head end)
 * @property {{color:string|number,from:number}} [tailTip] contrasting tail tip from `from` (0..1 along the tail) to the end
 */

/** Defaults: a generic small brown passerine (about 13 cm). */
export const PASSERINE_DEFAULTS = {
  size: 1,
  posture: 38,
  body: { length: 0.08, width: 0.048, depth: 0.046 },
  head: { radius: 0.0155, beakLength: 0.011, beakDepth: 0.0075, beakWidth: 0.0065 },
  tail: { length: 0.052, width: 0.027, lift: 16 },
  wing: { length: 0.044, width: 0.024, thickness: 0.0085 },
  legHeight: 0.04,
  sheen: 0,
  roughness: 0.72,
  featherScale: 1,
  collarFront: true,
  colors: {
    head: '#8a6a4a', headDark: '#3b2c20', collar: '#9a7a58', mantle: '#6a4e36', rump: '#8d6a45',
    breast: '#c9b08a', belly: '#e3d3b3', flank: '#b79a72', vent: '#d9c6a3', wing: '#5a4331', wingEdge: '#8d6e4b',
    tail: '#4d3a2a', tailEdge: '#6b5239', beak: '#4a4038', leg: '#5a4c44', eyeRing: '#d8c9b0',
  },
};

function merged(base, over) {
  const o = Array.isArray(base) ? base.slice() : { ...base };
  if (!over) return o;
  for (const k of Object.keys(over)) {
    o[k] = over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object'
      ? merged(base[k], over[k]) : over[k];
  }
  return o;
}


/**
 * Builds a perched passerine. Facing +Z, origin = the perch contact point between the feet.
 * Parts (all share one material): body (torso + legs), head (neck, head, beak, eyes), tail, two wings and two eyelids.
 * Returns an Animal-compatible object whose `update` is a no-op; attach behaviour with `createIdleAnimator`.
 * @param {() => number} rng
 * @param {PasserineParams} [params]
 * @returns {{object: THREE.Group, rig: THREE.Group, kind: 'passerine', parts: Record<string, THREE.Object3D>,
 *   size: number, height: number, length: number, perch: 'branch', update: Function, dispose: () => void}}
 */
export function createPasserine(rng, params = {}) {
  const P = merged(PASSERINE_DEFAULTS, params);
  const S = P.size * (0.97 + rng() * 0.06);
  const C = {};
  for (const k of Object.keys(P.colors)) C[k] = col(P.colors[k]);
  const th = (P.posture * Math.PI) / 180;
  const sn = Math.sin(th), cs = Math.cos(th);
  const f = [0, sn, cs], d = [0, cs, -sn];
  const B = [0, P.legHeight, 0];
  const at = (s, dd = 0, x = 0) => [B[0] + x, B[1] + f[1] * s + d[1] * dd, B[2] + f[2] * s + d[2] * dd];
  const bl = P.body.length * 0.5; // half length along the body axis
  const bw = P.body.width * 0.5, bd = P.body.depth * 0.5;
  const bo = P.backShift ?? 0, bs = P.head.beakStart ?? 0.665;
  const bandCols = P.bands ? P.bands.map((b) => col(b.color)) : null;
  const tipCol = P.tailTip ? col(P.tailTip.color) : null;
  const noise = (info, a) => 1 + (hash3(info.x * 311, info.y * 517, info.z * 233, a) - 0.5) * 0.12;

  // ---------- torso ----------
  const prof = [[-1.0, 0.0], [-0.82, 0.45], [-0.58, 0.78], [-0.24, 0.95], [0.15, 1.0], [0.5, 0.96], [0.74, 0.82], [0.9, 0.62], [1.0, 0.56]];
  const bodyNodes = prof.map(([u, r]) => ({ p: at(u * bl), rx: Math.max(0.0006, bw * r), ry: Math.max(0.0006, bd * r) }));
  const torsoColor = (out, info) => {
    const t = info.t, sy = info.sy;
    const black = smooth(-0.5 + bo, -0.02 + bo, sy + 0.2 * (t - 0.45)) * (1 - smooth(0.9, 0.97, t));
    const flankMix = smooth(-0.95, -0.1, sy);
    out.copy(C.belly).lerp(C.breast, smooth(0.25, 0.7, t)); // underparts
    out.lerp(C.flank, flankMix * 0.75);
    if (bandCols) {
      const ventral = 1 - smooth(0.1, 0.55, sy);
      for (let i = 0; i < bandCols.length; i++) {
        const b = P.bands[i];
        const e = b.edge ?? 0.03;
        out.lerp(bandCols[i], smooth(b.t0 - e, b.t0 + e, t) * (1 - smooth(b.t1 - e, b.t1 + e, t)) * ventral);
      }
    }
    out.lerp(C.mantle, black);
    const rump = (1 - smooth(0.2, 0.4, t)) * smooth(-0.05, 0.35, sy);
    out.lerp(C.rump, rump);
    out.lerp(C.vent, (1 - smooth(0.05, 0.2, t)) * (1 - smooth(-0.6, -0.1, sy)) * 0.8);
    const th0 = 0.86 - 0.12 * smooth(0, 0.6, sy);
    const front = P.collarFront ? 1 : smooth(0.1, 0.6, sy);
    out.lerp(C.collar, smooth(th0 - 0.07, th0 + 0.04, t) * front);
    out.multiplyScalar(noise(info, 1));
  };
  const legCol = (out) => out.copy(C.leg);
  const legs = [];
  for (const sx of [-1, 1]) {
    const x = sx * 0.0115;
    const leg = loft([
      { p: [x, P.legHeight - bd * 0.55, 0.002], rx: 0.0017, ry: 0.0017 },
      { p: [x, P.legHeight * 0.45, 0.003], rx: 0.0012, ry: 0.0012 },
      { p: [x, 0.004, 0.0038], rx: 0.0011, ry: 0.0011 },
    ], { segments: 6, color: legCol });
    legs.push(leg);
    const toes = [[0.012, -0.004], [0.0135, 0], [0.012, 0.004], [-0.009, 0]];
    for (const [tz, tx] of toes) {
      legs.push(loft([
        { p: [x, 0.0035, 0.0035], rx: 0.0011, ry: 0.0009 },
        { p: [x + tx * 0.5, 0.0012, 0.0035 + tz * 0.5], rx: 0.001, ry: 0.0008 },
        { p: [x + tx, -0.0025, 0.0035 + tz], rx: 0.0008, ry: 0.0007 },
      ], { segments: 5, color: legCol, up: [1, 0, 0] }));
    }
  }
  const bodyGeo = merge([
    loft(bodyNodes, { segments: 18, color: torsoColor, vScale: 1 / 0.04, uRepeat: 3 }),
    ...legs,
  ]);
  const bodyPivot = B;
  bodyGeo.translate(-B[0], -B[1], -B[2]);

  // ---------- head (local frame, origin = neck pivot) ----------
  const neckP = at(bl * 0.98, bd * 0.12);
  const R = P.head.radius, hs = R / 0.0155;
  const hn = [
    [0, 0, 0, 0.0125, 0.0125], [0, 0.004, 0.006, 0.0136, 0.0132], [0, 0.0092, 0.0132, 0.0138, 0.0136], [0, 0.0100, 0.0215, 0.0118, 0.0116],
    [0, 0.0088, 0.0262, 0.0066, 0.0068],
  ].map(([x, y, z, rx, ry]) => ({ p: [x, y * hs, z * hs], rx: rx * hs, ry: ry * hs }));
  const bz = hn[4].p[2], by = hn[4].p[1];
  const bL = P.head.beakLength, bD = P.head.beakDepth, bW = P.head.beakWidth;
  hn.push({ p: [0, by - 0.0003, bz + bL * 0.18], rx: bW * 0.92, ry: bD * 0.96 });
  hn.push({ p: [0, by - 0.0012, bz + bL * 0.5], rx: bW * 0.62, ry: bD * 0.64 });
  hn.push({ p: [0, by - 0.0028, bz + bL * 0.86], rx: bW * 0.22, ry: bD * 0.24 });
  const headColor = (out, info) => {
    const t = info.t, sx = info.sx, sy = info.sy;
    out.copy(C.collar);
    out.lerp(C.head, smooth(0.08, 0.3, t));
    // crown flecks
    out.lerp(C.headDark, smooth(0.5, 0.95, sy) * smooth(0.3, 0.75, hash3(info.x * 900, info.z * 900, 1.3)) * 0.12 * smooth(0.2, 0.4, t));
    // lores / chin mask
    const mask = smooth(0.5, 0.56, t) * (1 - smooth(0.64, 0.68, t));
    out.lerp(C.headDark, mask * (1 - smooth(0.1, 0.55, Math.abs(sy))) * 0.8);
    out.lerp(C.headDark, smooth(0.56, 0.62, t) * (1 - smooth(-0.95, -0.6, sy)) * 0.5 * (1 - smooth(0.64, 0.68, t)));
    out.lerp(C.beak, smooth(bs, bs + 0.035, t));
    out.multiplyScalar(noise(info, 2));
  };
  const eyeX = 0.0132 * hs, eyeY = 0.0124 * hs, eyeZ = 0.0168 * hs;
  const eyeParts = [];
  for (const sx of [-1, 1]) {
    eyeParts.push(blob([sx * eyeX, eyeY, eyeZ], [0.0020 * hs, 0.0033 * hs, 0.0033 * hs], C.eyeRing, { w: 10, h: 6 }));
    eyeParts.push(blob([sx * (eyeX + 0.0012 * hs), eyeY, eyeZ], [0.0020 * hs, 0.0029 * hs, 0.0029 * hs], 0x050507, { w: 10, h: 6 }));
  }
  // eye-stripe: a thin vertical ribbon hugging each side of the head, from behind the eye to the lores
  const maskParts = [];
  if (P.mask) {
    const m = P.mask, mc = col(m.color);
    const surf = (z, key) => { // head ring half extent at z (linear between spine nodes)
      for (let i = 0; i < hn.length - 1; i++) {
        const z0 = hn[i].p[2], z1 = hn[i + 1].p[2];
        if (z >= z0 && z <= z1) { const u = (z - z0) / (z1 - z0 || 1); return key === 'y' ? hn[i].p[1] + (hn[i + 1].p[1] - hn[i].p[1]) * u : hn[i][key] + (hn[i + 1][key] - hn[i][key]) * u; }
      }
      return hn[hn.length - 1][key === 'y' ? 'ry' : key];
    };
    for (const sgn of [-1, 1]) {
      const nodes = [];
      for (let k = 0; k <= 6; k++) {
        const z = (m.z0 + (m.z1 - m.z0) * (k / 6)) * hs;
        const rx = surf(z, 'rx'), ry = surf(z, 'ry'), ys = surf(z, 'y');
        const dy = (m.y ?? 0.0124) * hs - ys, f = Math.sqrt(Math.max(0.04, 1 - (dy / ry) * (dy / ry)));
        const taper = k === 0 || k === 6 ? 0.55 : 1;
        nodes.push({ p: [sgn * rx * f * 0.985, ys + dy, z], rx: 0.0009 * hs, ry: m.height * hs * taper });
      }
      maskParts.push(loft(nodes, { segments: 6, caps: 0.5, up: [0, 1, 0], color: (out) => out.copy(mc) }));
    }
  }
  const headGeo = merge([
    loft(hn, { segments: P.head.segments ?? 16, color: headColor, vScale: 1 / 0.025, uRepeat: 2, caps: 0.7 }),
    ...eyeParts,
    ...maskParts,
  ]);

  // ---------- tail ----------
  const tl = P.tail.length, tw = P.tail.width * 0.5, lift = (P.tail.lift * Math.PI) / 180;
  const tailP = at(-bl * 0.94, bd * 0.05);
  const tdir = [0, -f[1] * Math.cos(lift) + (-f[2]) * Math.sin(lift) * 0 + 0, 0];
  // direction: -f rotated about X by `lift` (positive lifts the tip)
  const fy = -f[1], fz = -f[2];
  tdir[1] = fy * Math.cos(lift) - fz * Math.sin(lift);
  tdir[2] = fy * Math.sin(lift) + fz * Math.cos(lift);
  const tailNodes = (P.tail.profile ?? [[0, 0.52, 1], [0.22, 0.66, 1], [0.55, 0.88, 0.92], [0.82, 1.0, 0.85], [1.0, 0.95, 0.7]]).map(([u, w, h0]) => [u, w, h0 * (P.tail.thickness ?? 0.0024)]).map(([u, w, h]) => ({
    p: [0, tailP[1] + tdir[1] * tl * u - 0.02 * u * u * tl, tailP[2] + tdir[2] * tl * u], rx: tw * w, ry: h,
  }));
  const tailGeo = loft(tailNodes, {
    segments: 12, power: 4, caps: 0.25, vScale: 1 / 0.03, uRepeat: 1.5,
    color: (out, info) => {
      out.copy(C.tail);
      out.lerp(C.tailEdge, smooth(0.75, 0.99, Math.abs(info.sx)) * 0.85);
      if (tipCol) out.lerp(tipCol, smooth(P.tailTip.from - 0.02, P.tailTip.from + 0.03, info.t));
      out.lerp(C.vent, (1 - smooth(-0.4, 0.2, info.sy)) * (P.tail.ventMix ?? 0.35));
      out.multiplyScalar(noise(info, 3));
    },
  });
  tailGeo.translate(-tailP[0], -tailP[1], -tailP[2]);

  // ---------- wings ----------
  const wl = P.wing.length, ww = P.wing.width * 0.5, wt = P.wing.thickness * 0.5;
  const wingNodesFor = (sgn) => [
    [0.38, 0.0165, 0.0105, 0.42, 0.5], [0.22, 0.0192, 0.0095, 0.85, 0.75], [0.0, 0.0188, 0.0088, 0.9, 0.8],
    [-0.28, 0.0158, 0.0082, 0.7, 0.7], [-0.58, 0.0115, 0.0072, 0.45, 0.5], [-0.78, 0.0078, 0.0068, 0.22, 0.27],
  ].map(([u, x, dd, tk, wd]) => ({ p: at(u * wl, dd, sgn * x), rx: wt * tk, ry: ww * wd }));
  const wingColor = (outer) => (out, info) => {
    const t = info.t, sy = info.sy;
    out.copy(C.wing);
    const outerFace = smooth(0.0, 0.8, outer * info.sx);
    const flight = smooth(0.25, 0.6, t);
    out.lerp(C.wingEdge, (smooth(-0.1, -0.85, sy) * 0.85 + 0.15) * outerFace * flight);
    out.lerp(C.wingEdge, smooth(0.8, 1.0, t) * 0.5);
    out.multiplyScalar(noise(info, 4));
  };
  const wingPivots = [], wingGeos = [];
  for (const sgn of [1, -1]) {
    const g = loft(wingNodesFor(sgn), { segments: 10, up: d, color: wingColor(sgn > 0 ? -1 : 1), vScale: 1 / 0.04, uRepeat: 1.2, caps: 0.5 });
    const pv = at(wl * 0.36, 0.0105, sgn * 0.0185);
    g.translate(-pv[0], -pv[1], -pv[2]);
    wingPivots.push(pv); wingGeos.push(g);
  }

  // ---------- eyelids (child meshes of the head) ----------
  const lidGeos = [];
  for (let i = 0; i < 2; i++) {
    const g = new THREE.SphereGeometry(0.0043 * hs, 10, 6, 0, Math.PI * 2, 0, 1.15);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { a[k * 3] = C.head.r; a[k * 3 + 1] = C.head.g; a[k * 3 + 2] = C.head.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    lidGeos.push(g);
  }

  // ---------- assemble (geometry is scaled by S; mesh positions likewise) ----------
  const tex = featherTexture(rng, { rows: 20, cols: 20, contrast: P.featherContrast ?? 0.22 });
  tex.repeat.set(1, 1);
  const mat = createFaunaMaterial({ map: tex, roughness: P.roughness, sheen: P.sheen });
  const object = new THREE.Group();
  object.name = 'passerine';
  const rig = new THREE.Group();
  object.add(rig);
  const mk = (geo, pivot, name) => {
    geo.scale(S, S, S);
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.position.set(pivot[0] * S, pivot[1] * S, pivot[2] * S);
    m.castShadow = true;
    m.receiveShadow = false;
    m.frustumCulled = false;
    m.matrixAutoUpdate = true;
    return m;
  };
  const body = mk(bodyGeo, bodyPivot, 'body');
  const head = mk(headGeo, neckP, 'head');
  const tail = mk(tailGeo, tailP, 'tail');
  const wingL = mk(wingGeos[0], wingPivots[0], 'wingL');
  const wingR = mk(wingGeos[1], wingPivots[1], 'wingR');
  const lidL = mk(lidGeos[0], [eyeX, eyeY, eyeZ], 'lidL');
  const lidR = mk(lidGeos[1], [-eyeX, eyeY, eyeZ], 'lidR');
  head.add(lidL, lidR);
  lidL.visible = lidR.visible = false; // shown only while blinking
  rig.add(body, head, tail, wingL, wingR);

  const box = new THREE.Box3().setFromObject(object);
  const height = box.max.y;
  const dispose = () => {
    for (const m of [body, head, tail, wingL, wingR, lidL, lidR]) m.geometry.dispose();
    tex.dispose(); mat.dispose();
  };
  return {
    kind: 'passerine', object, rig, size: S, height, length: P.body.length + P.tail.length * 0.85 + P.head.radius * 2 + P.head.beakLength,
    perch: 'branch', parts: { body, head, tail, wingL, wingR, lidL, lidR }, params: P,
    update() {}, dispose,
  };
}
