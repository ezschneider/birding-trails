import * as THREE from 'three';
import { loft, blob, merge, smooth, col } from './loft.js';
import { lizardBodyTexture, lizardTailTexture, lizardHeadTexture, lizardJawTexture } from './textures.js';
import { createFaunaMaterial } from './material.js';

/**
 * @typedef {object} LizardParams
 * @property {number} [size=1] uniform scale
 * @property {number} [bodyWidth=1] trunk width factor (1 = a stout 13 cm wide teiu)
 * @property {number} [bodyHeight=1] trunk depth factor
 * @property {number} [bodyLength=1] shoulder-to-hip distance factor
 * @property {number} [tailLength=0.75] metres
 * @property {number} [headSize=1] head scale factor
 * @property {number} [limbSplay=1] how far the limbs are splayed sideways
 * @property {number} [roughness=0.5]
 * @property {{base?: string|number, cream?: string|number, iris?: string|number, tongue?: string|number}} [colors]
 */

/** Defaults tuned for a Salvator merianae (teiu), about 1.25 m with the tail. */
export const LIZARD_DEFAULTS = {
  size: 1, bodyWidth: 1.18, bodyHeight: 0.95, bodyLength: 1.15, tailLength: 0.9, headSize: 1, limbSplay: 1, roughness: 0.5,
  colors: { base: '#14100e', cream: '#e9dcc2', iris: '#6a2f1c', tongue: '#74434e' },
};

/**
 * Builds a lizard resting on the ground, facing +Z, origin = belly contact. Parts: body (trunk + four limbs),
 * tail (bendable on the CPU through `animal.tailBend`), head (upper skull + neck joint), jaw (lower jaw, child of head),
 * features (eyes, nostrils, ear holes; child of head) and a forked tongue (child of head, hidden until flicked).
 * @param {() => number} rng
 * @param {LizardParams} [params]
 * @returns {{object: THREE.Group, rig: THREE.Group, kind: 'lizard', parts: Record<string, THREE.Object3D>,
 *   tailBend: {apply: (sway: number) => void}, size: number, height: number, length: number, perch: 'ground',
 *   update: Function, dispose: () => void}}
 */
export function createLizard(rng, params = {}) {
  const P = { ...LIZARD_DEFAULTS, ...params, colors: { ...LIZARD_DEFAULTS.colors, ...(params.colors || {}) } };
  const S = P.size * (0.97 + rng() * 0.06);
  const bw = P.bodyWidth, bh = P.bodyHeight, bl = P.bodyLength, hsz = P.headSize, sp = P.limbSplay;
  const white = (out, info) => { out.setScalar(0.8 + 0.2 * smooth(-1, 0.4, info.sy)); };

  // ---------- trunk (hips -> neck, T = +Z) ----------
  const Y0 = 0.066 * bh;
  const trunk = [
    [-0.175, 0.056, 0.050, 0.046], [-0.12, 0.066, 0.058, 0.054], [-0.03, 0.071, 0.062, 0.059], [0.06, 0.071, 0.060, 0.058],
    [0.125, 0.068, 0.057, 0.056], [0.17, 0.065, 0.053, 0.052], [0.2, 0.064, 0.047, 0.047], [0.222, 0.064, 0.04, 0.04],
  ].map(([z, y, rx, ry]) => ({ p: [0, y * bh, z * bl], rx: rx * bw, ry: ry * bh }));
  const trunkGeo = loft(trunk, { segments: 24, vScale: 1 / 0.105, color: white, caps: 0.3 });

  // ---------- limbs ----------
  const limbs = [];
  const limbCol = (out, info) => out.setScalar(0.85 + 0.15 * smooth(-1, 0.4, info.sy));
  const limb = (pts, k = 1) => loft(pts.map(([x, y, z, rx, ry]) => ({ p: [x, y, z], rx: rx * 1.2 * k, ry: ry * 1.2 * k })), { segments: 10, vScale: 1 / 0.06, color: limbCol, caps: 0.6 });
  const toe = (px, py, pz, ang, len, r) => {
    const dx = Math.sin(ang), dz = Math.cos(ang);
    return loft([
      { p: [px, py + 0.001, pz], rx: r, ry: r * 0.8 },
      { p: [px + dx * len * 0.5, py, pz + dz * len * 0.5], rx: r * 0.85, ry: r * 0.72 },
      { p: [px + dx * len, py - 0.001, pz + dz * len], rx: r * 0.55, ry: r * 0.5 },
    ], { segments: 6, vScale: 1 / 0.06, color: limbCol, caps: 0.8 });
  };
  for (const s of [-1, 1]) {
    const X = (v) => s * v * sp;
    // fore limb: shoulder, elbow out and back, forearm forward, flat hand
    limbs.push(limb([
      [s * 0.05, 0.056 * bh, 0.13 * bl, 0.028, 0.026], [X(0.125), 0.066, 0.1 * bl, 0.021, 0.02],
      [X(0.146), 0.026, 0.14 * bl, 0.014, 0.014], [X(0.152), 0.011, 0.178 * bl, 0.012, 0.008],
    ]));
    for (let i = 0; i < 5; i++) limbs.push(toe(X(0.152) + s * (i - 2) * 0.006, 0.006, 0.185 * bl, s * (0.18 + (i - 2) * 0.2) * 0.8 + (i - 2) * 0.08, 0.04 + (i === 2 ? 0.012 : 0), 0.0058));
    // hind limb: thigh out and forward, shank back, long foot
    limbs.push(limb([
      [s * 0.05, 0.058 * bh, -0.118 * bl, 0.032, 0.03], [X(0.15), 0.064, -0.06 * bl, 0.024, 0.023],
      [X(0.13), 0.022, -0.115 * bl, 0.0165, 0.016], [X(0.14), 0.01, -0.09 * bl, 0.013, 0.008],
    ], 1.3));
    for (let i = 0; i < 5; i++) limbs.push(toe(X(0.14) + s * (i - 2) * 0.006, 0.006, -0.082 * bl, s * (0.2 + (i - 2) * 0.2) * 0.7 + (i - 2) * 0.08, 0.05 + (i === 3 ? 0.014 : 0), 0.0062));
  }
  const bodyGeo = merge([trunkGeo, ...limbs]);
  const bodyPivot = [0, Y0, 0];
  bodyGeo.translate(0, -Y0, 0);

  // ---------- tail (root inside the hips, T = -Z) ----------
  const L = P.tailLength;
  const tz0 = -0.16 * bl;
  const tail = [];
  const NT = 30;
  for (let i = 0; i <= NT; i++) {
    const u = i / NT;
    const r = 0.048 * Math.pow(1 - u, 1.0) + 0.0016;
    const yHi = 0.058 * bh;
    const y = r * 0.9 + 0.004 + (yHi - 0.048 * 0.9 - 0.004) * Math.pow(1 - u, 2.2);
    tail.push({ p: [0.11 * Math.sin(u * 3.2) * Math.min(1, u * 1.6), y, tz0 - u * L], rx: r * bw, ry: r * 0.95 });
  }
  const tailGeo = loft(tail, { segments: 16, vScale: 1 / 0.09, caps: 0.6, color: (out, info) => out.setScalar((0.22 + 0.78 * smooth(0.28, 0.62, info.t)) * (0.85 + 0.15 * smooth(-1, 0.4, info.sy))) }); // bands fade in towards the rear half
  const tailPivot = [0, tail[0].p[1], tz0];
  tailGeo.translate(-tailPivot[0], -tailPivot[1], -tailPivot[2]);

  // ---------- head (local frame, origin = neck joint) ----------
  const ZF = 1.0; // head length factor: the teiu has a short, deep head
  const hh = (nodes) => nodes.map(([y, z, rx, ry]) => ({ p: [0, y * hsz, z * hsz * ZF], rx: rx * hsz, ry: ry * hsz * 1.08 }));
  const headNodes = hh([
    [0.008, 0.0, 0.046, 0.034], [0.012, 0.03, 0.052, 0.039], [0.012, 0.06, 0.046, 0.035],
    [0.010, 0.085, 0.034, 0.027], [0.008, 0.103, 0.024, 0.021], [0.007, 0.113, 0.014, 0.015], [0.006, 0.118, 0.006, 0.0075],
  ]);
  const headGeo0 = loft(headNodes, { segments: 22, bottom: 0.8, vScale: 1 / 0.125, color: white, caps: 0.5 });
  // The jaw is a thin chin slab tucked inside the head outline: the mouth reads as closed.
  const jawNodes = hh([
    [-0.016, 0.02, 0.040, 0.0065], [-0.0156, 0.03, 0.046, 0.0065], [-0.0124, 0.06, 0.040, 0.0065],
    [-0.007, 0.085, 0.029, 0.006], [-0.0045, 0.103, 0.019, 0.0052], [-0.003, 0.112, 0.01, 0.004],
  ]);
  const jawGeo = loft(jawNodes, { segments: 18, vScale: 1 / 0.1, color: white, caps: 0.5 });
  const jawPivot = [0, -0.012 * hsz, 0.02 * hsz * ZF];
  jawGeo.translate(-jawPivot[0], -jawPivot[1], -jawPivot[2]);

  const C = P.colors;
  const feats = [];
  const ex = 0.0415 * hsz, ey = 0.0235 * hsz, ez = 0.058 * hsz * ZF;
  for (const s of [-1, 1]) {
    feats.push(blob([s * ex, ey, ez], [0.0032 * hsz, 0.0115 * hsz, 0.0105 * hsz], 0x0d0b0a, { w: 12, h: 8 }));
    feats.push(blob([s * (ex + 0.0006 * hsz), ey, ez], [0.0032 * hsz, 0.0098 * hsz, 0.0088 * hsz], 0xd7c58f, { w: 12, h: 8 }));
    feats.push(blob([s * (ex + 0.0013 * hsz), ey, ez], [0.0032 * hsz, 0.0078 * hsz, 0.0078 * hsz], C.iris, { w: 12, h: 8 }));
    feats.push(blob([s * (ex + 0.0022 * hsz), ey, ez + 0.0004], [0.0028 * hsz, 0.0043 * hsz, 0.0043 * hsz], 0x030303, { w: 10, h: 6 }));
    feats.push(blob([s * 0.0075 * hsz, 0.0185 * hsz, 0.104 * hsz * ZF], [0.0032 * hsz, 0.002 * hsz, 0.004 * hsz], 0x050403, { w: 8, h: 5 }));
    feats.push(blob([s * 0.0505 * hsz, 0.016 * hsz, 0.008 * hsz], [0.002 * hsz, 0.0075 * hsz, 0.0055 * hsz], 0x0b0908, { w: 8, h: 5 }));
  }
  const featGeo = merge(feats);

  // ---------- forked tongue (local frame, origin = root, extends along +Z) ----------
  const tg = col(C.tongue), tk = col(0x120a0c);
  const tcol = (out, info) => out.copy(tg).lerp(tk, smooth(0.6, 1, info.t));
  const tongueGeo = merge([
    loft([{ p: [0, 0, 0], rx: 0.0042, ry: 0.0016 }, { p: [0, 0, 0.05], rx: 0.0036, ry: 0.0013 }, { p: [0, 0, 0.075], rx: 0.0032, ry: 0.0012 }], { segments: 6, color: tcol, caps: 0.4 }),
    ...[-1, 1].map((s) => loft([
      { p: [s * 0.001, 0, 0.07], rx: 0.0021, ry: 0.0011 }, { p: [s * 0.006, 0, 0.088], rx: 0.0018, ry: 0.001 }, { p: [s * 0.012, 0, 0.104], rx: 0.0008, ry: 0.0007 },
    ], { segments: 5, color: tcol, caps: 0.5 })),
  ]);
  const tonguePivot = [0, -0.004 * hsz, 0.1 * hsz * ZF];

  // ---------- assemble ----------
  const texBody = lizardBodyTexture(rng), texTail = lizardTailTexture(rng), texHead = lizardHeadTexture(rng), texJaw = lizardJawTexture(rng);
  const mk = (map) => createFaunaMaterial({ map, roughness: P.roughness });
  const mats = { body: mk(texBody), tail: mk(texTail), head: mk(texHead), jaw: mk(texJaw), plain: createFaunaMaterial({ roughness: 0.32 }) };
  const object = new THREE.Group();
  object.name = 'lizard';
  const rig = new THREE.Group();
  object.add(rig);
  const part = (geo, mat, pivot, name, cast = true) => {
    geo.scale(S, S, S);
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.position.set(pivot[0] * S, pivot[1] * S, pivot[2] * S);
    m.castShadow = cast;
    m.receiveShadow = false;
    m.frustumCulled = false;
    return m;
  };
  const body = part(bodyGeo, mats.body, bodyPivot, 'body');
  const tailM = part(tailGeo, mats.tail, tailPivot, 'tail');
  const headJ = [0, 0.064 * bh, 0.205 * bl];
  const head = part(headGeo0, mats.head, headJ, 'head');
  const jaw = part(jawGeo, mats.jaw, jawPivot, 'jaw');
  const features = part(featGeo, mats.plain, [0, 0, 0], 'features', false);
  const tongue = part(tongueGeo, mats.plain, tonguePivot, 'tongue', false);
  tongue.visible = false;
  head.add(jaw, features, tongue);
  rig.add(body, tailM, head);

  // CPU tail bend: lateral shear growing towards the tip (no allocations after this point).
  const posAttr = tailM.geometry.attributes.position;
  const rest = posAttr.array.slice();
  const tw = new Float32Array(posAttr.count);
  for (let i = 0; i < tw.length; i++) tw[i] = Math.min(1, Math.max(0, -rest[i * 3 + 2] / (L * S)));
  const tailBend = {
    apply(sway) {
      const a = posAttr.array, k = sway * L * S;
      for (let i = 0, n = tw.length; i < n; i++) {
        const t = tw[i];
        a[i * 3] = rest[i * 3] + k * t * t * (0.6 + 0.4 * t);
      }
      posAttr.needsUpdate = true;
    },
  };

  const box = new THREE.Box3().setFromObject(object);
  const dispose = () => {
    for (const m of [body, tailM, head, jaw, features, tongue]) m.geometry.dispose();
    for (const m of Object.values(mats)) m.dispose();
    for (const t of [texBody, texTail, texHead, texJaw]) t.dispose();
  };
  return {
    kind: 'lizard', object, rig, size: S, height: box.max.y, length: box.max.z - box.min.z, perch: 'ground',
    parts: { body, tail: tailM, head, jaw, features, tongue }, tailBend, params: P,
    update() {}, dispose,
  };
}


