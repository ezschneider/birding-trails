import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';
import { createPolylineIndex } from '../terrain/polyline.js';
import { applyWind } from '../shaders/wind.js';

/**
 * Painted forest-wall backdrop: a few layered, terrain-following vertical cards (one draw call per layer) that fill
 * the view beyond the zone where individual plants are scattered (see terrain/zones.js). Each layer is a ring of
 * quads around the trail at a minimum distance, textured with a procedurally painted silhouette strip (trunks,
 * crowns, palms, tree ferns, lianas) with alpha cutout. The strip is grey-scale; `tint` multiplies it and scene
 * fog does the atmospheric perspective, so far layers fade naturally. Biome-agnostic: a trail supplies its own
 * `tileset` (silhouette recipe) and layer parameters.
 */

/**
 * @typedef {object} BackdropLayer
 * @property {number} distance minimum distance from the trail axis in metres (e.g. 45, 70, 110)
 * @property {number} height card height in metres (wall: includes the buried part, see `bury`)
 * @property {number|string|THREE.Color} [tint=0x2a4630] multiplies the grey-scale silhouettes (use darker for near)
 * @property {number} [density=1] silhouette count multiplier (0.3 sparse .. 1.5 dense)
 * @property {'wall'|'canopy'} [kind='wall'] `wall` stands on the terrain, `canopy` is a hanging crown band above
 * @property {number} [baseY] canopy only: height of the band bottom above the ground (default 0.45 * height)
 * @property {number} [bury=3] wall only: metres of the card sunk below the terrain
 * @property {boolean|{strength?:number, frequency?:number}} [wind] sway via applyWind (weight = uv.y), default off
 * @property {string|BackdropTileset} [tileset] overrides the global tileset for this layer
 * @property {number} [seed] overrides the derived texture seed
 */

/**
 * @typedef {object} BackdropElement one silhouette recipe. `draw` paints grey-scale shapes on the 2D context.
 * @property {number} weight relative frequency
 * @property {[number, number]} height min/max height as a fraction of the strip height (wall) or hang depth (canopy)
 * @property {(g: CanvasRenderingContext2D, rng: () => number, e: {x:number, y:number, h:number, v:number, u:number}) => void} draw
 *   x = centre column (px), y = base (wall) or top (canopy) in px, h = height px, v = brightness 0..1 (far = lighter),
 *   u = pixel scale (strip height / 512)
 */

/**
 * @typedef {object} BackdropTileset
 * @property {string} id
 * @property {BackdropElement[]} wall elements of ground-standing layers
 * @property {BackdropElement[]} [canopy] elements hanging from the top of canopy bands
 * @property {number} [understory=0.1] fraction of the wall strip filled by a dark bush band at the base (0 = none)
 * @property {number} [count=26] silhouettes per strip at density 1
 */

const TAU = Math.PI * 2;
const gray = (v) => { const c = Math.round(255 * Math.min(1, Math.max(0, v))); return `rgb(${c},${c},${c})`; };

/** Small painting helpers, exported so trails can write their own tilesets. */
export const backdropPaint = {
  /** Filled ellipse. */
  blob(g, x, y, rx, ry, v) {
    g.fillStyle = gray(v);
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
  },
  /** Leafy crown: overlapping clumps, lighter on top, ragged rim. `flat` < 1 squashes it vertically. */
  crown(g, rng, cx, cy, r, v, flat = 0.75) {
    const n = 16 + Math.round(r / 3);
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU, d = r * Math.sqrt(rng()) * 0.8;
      const y = cy + Math.sin(a) * d * flat;
      const top = Math.max(-1, Math.min(1, (cy - y) / (r * flat)));
      backdropPaint.blob(g, cx + Math.cos(a) * d, y, r * (0.22 + 0.25 * rng()), r * flat * (0.2 + 0.22 * rng()), v * (0.88 + 0.22 * top));
    }
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU;
      const y = cy + Math.sin(a) * r * 0.92 * flat;
      backdropPaint.blob(g, cx + Math.cos(a) * r * 0.92, y, r * (0.1 + 0.12 * rng()), r * flat * (0.1 + 0.1 * rng()), v * (0.9 + 0.2 * (cy - y) / (r * flat + 1)));
    }
  },
  /** Tapered trunk with a flared base. */
  trunk(g, x, baseY, topY, w, v, lean = 0, flare = 1.8) {
    const h = baseY - topY;
    g.fillStyle = gray(v);
    g.beginPath();
    g.moveTo(x - w * flare, baseY);
    g.quadraticCurveTo(x - w * 0.55, baseY - h * 0.08, x - w * 0.5 + lean * 0.4, baseY - h * 0.35);
    g.lineTo(x - w * 0.4 + lean, topY);
    g.lineTo(x + w * 0.4 + lean, topY);
    g.lineTo(x + w * 0.5 + lean * 0.4, baseY - h * 0.35);
    g.quadraticCurveTo(x + w * 0.55, baseY - h * 0.08, x + w * flare, baseY);
    g.closePath(); g.fill();
  },
  /** Arching pinnate frond (stem plus drooping leaflets). */
  frond(g, x, y, angle, len, thick, v, droop = 0.6) {
    g.strokeStyle = gray(v); g.lineCap = 'round';
    const steps = 9;
    let px = x, py = y;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const a = angle + droop * t * t * (Math.cos(angle) >= 0 ? 1 : -1);
      const nx = px + Math.sin(a) * len / steps, ny = py - Math.cos(a) * len / steps + droop * len * t * 0.05;
      g.lineWidth = Math.max(1, thick * (1 - t * 0.6));
      g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      if (i > 1) {
        const ll = len * 0.2 * (1 - t * 0.5);
        g.lineWidth = Math.max(1, thick * 0.5);
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(nx, ny);
          g.lineTo(nx + Math.cos(a) * s * ll, ny + Math.sin(a) * s * ll * 0.8 + ll * 0.5);
          g.stroke();
        }
      }
      px = nx; py = ny;
    }
  },
  /** Thin hanging liana. */
  liana(g, rng, x, y, len, w, v) {
    g.strokeStyle = gray(v); g.lineWidth = Math.max(1, w); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y);
    const sway = (rng() - 0.5) * len * 0.12;
    g.bezierCurveTo(x + sway, y + len * 0.3, x - sway, y + len * 0.65, x + sway * 0.5, y + len);
    g.stroke();
  },
};

const { blob, crown, trunk, frond, liana } = backdropPaint;

const RAINFOREST = /** @type {BackdropTileset} */ ({
  id: 'rainforest',
  understory: 0.11,
  count: 26,
  wall: [
    { // broadleaf tree with a buttressed trunk and lianas
      weight: 6, height: [0.5, 0.88],
      draw(g, rng, { x, y, h, v, u }) {
        const r = h * (0.17 + 0.07 * rng());
        trunk(g, x, y, y - h + r * 1.1, Math.max(2, h * 0.03), v * 0.85, (rng() - 0.5) * 8 * u);
        crown(g, rng, x, y - h + r * 0.9, r, v, 0.7);
        for (let i = 0; i < 2; i++) liana(g, rng, x + (rng() - 0.5) * r * 1.4, y - h + r * 1.3, h * (0.25 + 0.3 * rng()), 1.6 * u, v * 0.8);
      },
    },
    { // emergent with a wide flat crown
      weight: 2, height: [0.8, 0.97],
      draw(g, rng, { x, y, h, v }) {
        const r = h * 0.2;
        trunk(g, x, y, y - h + r, h * 0.028, v * 0.8, 0, 2.4);
        crown(g, rng, x, y - h + r * 0.7, r * 1.4, v, 0.45);
      },
    },
    { // palm: slender trunk, radial arching fronds
      weight: 3, height: [0.4, 0.7],
      draw(g, rng, { x, y, h, v, u }) {
        trunk(g, x, y, y - h, Math.max(2, h * 0.018), v * 0.85, (rng() - 0.5) * 6 * u, 1.2);
        const n = 9, len = h * 0.34;
        for (let i = 0; i < n; i++) frond(g, x, y - h, -1.4 + (2.8 * i) / (n - 1) + (rng() - 0.5) * 0.2, len * (0.75 + 0.4 * rng()), 3 * u, v);
      },
    },
    { // tree fern: short trunk, drooping crown
      weight: 3, height: [0.16, 0.3],
      draw(g, rng, { x, y, h, v, u }) {
        trunk(g, x, y, y - h, Math.max(2, h * 0.05), v * 0.8, 0, 1.3);
        const n = 10, len = h * 0.9;
        for (let i = 0; i < n; i++) frond(g, x, y - h, -1.5 + (3 * i) / (n - 1) + (rng() - 0.5) * 0.25, len * (0.8 + 0.4 * rng()), 2.4 * u, v, 0.9);
      },
    },
    { // shrub / sapling clump
      weight: 3, height: [0.1, 0.2],
      draw(g, rng, { x, y, h, v }) { crown(g, rng, x, y - h * 0.55, h * 0.6, v * 0.9, 0.8); },
    },
  ],
  canopy: [
    {
      weight: 5, height: [0.35, 0.8],
      draw(g, rng, { x, y, h, v }) { crown(g, rng, x, y + h * 0.45, h * 0.55, v, 0.65); },
    },
    {
      weight: 2, height: [0.5, 1],
      draw(g, rng, { x, y, h, v, u }) { liana(g, rng, x, y, h, 2 * u, v * 0.8); },
    },
  ],
});

const SAVANNA = /** @type {BackdropTileset} */ ({
  id: 'savanna',
  understory: 0.06,
  count: 14,
  wall: [
    { // flat-topped tree, thin trunk
      weight: 4, height: [0.3, 0.6],
      draw(g, rng, { x, y, h, v }) {
        const r = h * 0.3;
        trunk(g, x, y, y - h + r * 0.4, Math.max(2, h * 0.03), v * 0.8, (rng() - 0.5) * h * 0.1, 1.5);
        crown(g, rng, x, y - h + r * 0.35, r, v, 0.32);
      },
    },
    { // tall palm (buriti / carnauba like)
      weight: 3, height: [0.45, 0.8],
      draw(g, rng, { x, y, h, v, u }) {
        trunk(g, x, y, y - h, Math.max(2, h * 0.02), v * 0.85, 0, 1.2);
        const n = 12, len = h * 0.3;
        for (let i = 0; i < n; i++) frond(g, x, y - h, -1.5 + (3 * i) / (n - 1) + (rng() - 0.5) * 0.2, len * (0.8 + 0.4 * rng()), 3 * u, v, 0.8);
      },
    },
    { // low shrubs
      weight: 6, height: [0.06, 0.14],
      draw(g, rng, { x, y, h, v }) { crown(g, rng, x, y - h * 0.5, h * 0.9, v * 0.95, 0.55); },
    },
  ],
  canopy: [{ weight: 1, height: [0.2, 0.4], draw(g, rng, { x, y, h, v }) { crown(g, rng, x, y + h * 0.3, h * 0.6, v, 0.4); } }],
});

/** Built-in tilesets by name. Add your own object `{id, wall, canopy?, understory?, count?}` via `opts.tileset`. */
export const BACKDROP_TILESETS = { rainforest: RAINFOREST, savanna: SAVANNA };

/** Reasonable starting layers for a dense forest: three walls and a canopy band. */
export const DEFAULT_BACKDROP_LAYERS = Object.freeze([
  { distance: 45, height: 38, tint: 0x1d3322, density: 1 },
  { distance: 70, height: 55, tint: 0x28442f, density: 1 },
  { distance: 110, height: 80, tint: 0x375a43, density: 0.9 },
  { distance: 55, height: 26, tint: 0x16281b, density: 1, kind: 'canopy', baseY: 16 },
]);

/** Strip texture size by quality (width x height, aspect 4:1). */
const STRIP_SIZE = { high: [2048, 512], medium: [1024, 256], low: [512, 128] };

/**
 * Creates the backdrop layers. Build time: paints the strips and the ring geometry. Runtime cost: one draw call
 * per layer, no per-frame work (wind, when enabled, is a vertex shader).
 *
 * @param {object} o
 * @param {{polyline: import('../terrain/polyline.js').Polyline}} o.trail trail from `createTrail` (its polyline defines the clear zone)
 * @param {(x:number, z:number) => number} o.heightAt terrain height (the cards follow it)
 * @param {BackdropLayer[]} [o.layers=DEFAULT_BACKDROP_LAYERS]
 * @param {number} [o.seed=1]
 * @param {string|BackdropTileset} [o.tileset='rainforest'] name in BACKDROP_TILESETS or a custom tileset
 * @param {'high'|'medium'|'low'} [o.quality='high']
 * @param {number} [o.anisotropy=4]
 * @param {boolean|{strength?:number, frequency?:number}} [o.wind=false] default for layers without their own `wind`
 * @returns {{group: THREE.Group, layers: THREE.Mesh[], drawCalls: number, triangles: number, dispose: () => void}}
 *   add `group` to the scene (fog applies to it; no per-frame update needed)
 */
export function createBackdrop(o) {
  const layers = o.layers ?? DEFAULT_BACKDROP_LAYERS;
  const seed = o.seed ?? 1;
  const quality = o.quality ?? 'high';
  const [W, H] = STRIP_SIZE[quality] ?? STRIP_SIZE.high;
  const group = new THREE.Group();
  group.name = 'backdrop';
  const meshes = [];
  let triangles = 0;

  // Ring centre: mean of the trail polyline; extent: farthest trail point from it.
  const poly = o.trail.polyline;
  let cx = 0, cz = 0;
  for (let i = 0; i < poly.count; i++) { cx += poly.x[i]; cz += poly.z[i]; }
  cx /= poly.count; cz /= poly.count;
  let extent = 0;
  for (let i = 0; i < poly.count; i++) extent = Math.max(extent, Math.hypot(poly.x[i] - cx, poly.z[i] - cz));

  layers.forEach((layer, li) => {
    const tileset = resolveTileset(layer.tileset ?? o.tileset ?? 'rainforest');
    const kind = layer.kind ?? 'wall';
    const bury = kind === 'wall' ? layer.bury ?? 3 : 0;
    const texture = paintStrip(tileset, kind, W, H, layer.seed ?? seed * 1009 + li * 7919, layer.density ?? 1,
      1 - bury / layer.height, o.anisotropy ?? 4);
    const material = new THREE.MeshBasicMaterial({
      map: texture, color: new THREE.Color(layer.tint ?? 0x2a4630), alphaTest: 0.4, side: THREE.DoubleSide,
      alphaToCoverage: true, transparent: false,
    });
    const wind = layer.wind ?? o.wind;
    if (wind) applyWind(material, { weight: 'uv', strength: 0.5, frequency: 0.6, flutter: 0, heightRange: 1, ...(wind === true ? {} : wind) });
    // Cards within ~30 m of the camera (e.g. viewpoints at the rim) fade out instead of showing as dark slabs.
    const prevCompile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      prevCompile?.(shader, renderer);
      // Cards far below an elevated camera (rim overview) would read as dark slabs seen from above: fade the
      // part of the nearer wall that lies well below the eye. Ground-level cameras are never affected.
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'varying float vBdY;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vBdY = ( modelMatrix * vec4( transformed, 1.0 ) ).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'varying float vBdY;\nvoid main() {')
        .replace('#include <map_fragment>',
          '#include <map_fragment>\n  diffuseColor.a *= smoothstep( 22.0, 38.0, vFogDepth );\n'
          + '  diffuseColor.a *= 1.0 - smoothstep( -2.0, 8.0, cameraPosition.y - vBdY ) * ( 1.0 - smoothstep( 70.0, 110.0, vFogDepth ) );');
    };
    const prevKey = material.customProgramCacheKey?.bind(material);
    material.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|backdropNear`;
    const geo = buildRing(poly, cx, cz, extent, o.heightAt, layer, kind, bury);
    const mesh = new THREE.Mesh(geo.geometry, material);
    mesh.name = `backdrop-${kind}-${layer.distance}`;
    mesh.frustumCulled = false; // the ring surrounds the camera
    mesh.renderOrder = -1;
    mesh.userData.repeats = geo.repeats;
    texture.repeat.set(geo.repeats, 1);
    group.add(mesh);
    meshes.push(mesh);
    triangles += geo.geometry.index.count / 3;
  });

  return {
    group, layers: meshes, drawCalls: meshes.length, triangles,
    dispose() {
      for (const m of meshes) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
      group.clear();
    },
  };
}

/** @private */
function resolveTileset(t) {
  if (typeof t === 'string') {
    if (!BACKDROP_TILESETS[t]) throw new Error(`createBackdrop: unknown tileset "${t}"`);
    return BACKDROP_TILESETS[t];
  }
  return t;
}

/** Ring geometry: radii from a ray march against the dilated trail, max-filtered then blurred so they never shrink. @private */
function buildRing(poly, cx, cz, extent, heightAt, layer, kind, bury) {
  const D = layer.distance;
  const index = createPolylineIndex(poly, D);
  const rMax = extent + D + 12;
  const n = 256;
  let r = new Float32Array(n);
  for (let a = 0; a < n; a++) {
    const ang = (a / n) * TAU, ca = Math.cos(ang), sa = Math.sin(ang);
    let hit = D * 0.5;
    for (let rr = rMax; rr > 0; rr -= 2) {
      if (index.query(cx + ca * rr, cz + sa * rr) !== Infinity) { hit = rr; break; }
    }
    r[a] = hit + 3;
  }
  const K = 8;
  const mx = new Float32Array(n), bl = new Float32Array(n);
  for (let a = 0; a < n; a++) {
    let m = 0;
    for (let k = -K; k <= K; k++) m = Math.max(m, r[(a + k + n) % n]);
    mx[a] = m;
  }
  for (let a = 0; a < n; a++) {
    let s = 0;
    for (let k = -K; k <= K; k++) s += mx[(a + k + n) % n];
    bl[a] = s / (2 * K + 1);
  }
  r = bl;

  const px = new Float32Array(n + 1), pz = new Float32Array(n + 1), cum = new Float32Array(n + 1);
  for (let a = 0; a <= n; a++) {
    const ang = ((a % n) / n) * TAU, rr = r[a % n];
    px[a] = cx + Math.cos(ang) * rr; pz[a] = cz + Math.sin(ang) * rr;
    if (a > 0) cum[a] = cum[a - 1] + Math.hypot(px[a] - px[a - 1], pz[a] - pz[a - 1]);
  }
  const total = cum[n];
  const tileW = layer.height * (kind === 'wall' ? 4 : 4);
  const repeats = Math.max(1, Math.round(total / tileW));
  const pos = new Float32Array((n + 1) * 2 * 3), uv = new Float32Array((n + 1) * 2 * 2);
  const idx = new Uint32Array(n * 6);
  for (let a = 0; a <= n; a++) {
    const g = heightAt(px[a], pz[a]);
    const y0 = kind === 'wall' ? g - bury : g + (layer.baseY ?? layer.height * 0.45);
    const y1 = kind === 'wall' ? g - bury + layer.height : y0 + layer.height;
    const k = a * 2;
    pos.set([px[a], y0, pz[a], px[a], y1, pz[a]], k * 3);
    uv.set([cum[a] / total, 0, cum[a] / total, 1], k * 2);
    if (a < n) {
      const i = a * 6;
      idx[i] = k; idx[i + 1] = k + 2; idx[i + 2] = k + 1;
      idx[i + 3] = k + 1; idx[i + 4] = k + 2; idx[i + 5] = k + 3;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  geometry.computeBoundingSphere();
  return { geometry, repeats };
}

/**
 * Paints a seamless grey-scale silhouette strip as an RGBA DataTexture (transparent texels carry the mean colour so
 * mip filtering does not darken the cutout edges). Rows are flipped so v = 1 is the top.
 * @private
 */
function paintStrip(tileset, kind, W, H, seed, density, groundFrac, anisotropy) {
  const rng = mulberry32(seed);
  const cv = makeCanvas(W, H);
  const g = cv.getContext('2d', { willReadFrequently: true });
  const u = H / 512;
  const list = (kind === 'canopy' ? tileset.canopy : tileset.wall) ?? tileset.wall;
  const total = list.reduce((s, e) => s + e.weight, 0);
  const count = Math.max(2, Math.round((tileset.count ?? 26) * density * (kind === 'canopy' ? 1.4 : 1)));

  // Pick elements, give each a depth (far = small and light, near = bigger and dark) and paint far first.
  const items = [];
  for (let i = 0; i < count; i++) {
    let t = rng() * total, el = list[0];
    for (const e of list) { t -= e.weight; if (t <= 0) { el = e; break; } }
    items.push({ el, x: rng() * W, depth: rng(), hr: rng() });
  }
  items.sort((a, b) => b.depth - a.depth);
  const wrap = (fn, x, margin) => { fn(x); if (x < margin) fn(x + W); if (x > W - margin) fn(x - W); };

  if (kind === 'canopy') {
    // Solid top band with a ragged lower edge made by the hanging clumps.
    g.fillStyle = gray(0.55); g.fillRect(0, 0, W, H * 0.22);
    for (const it of items) {
      const [h0, h1] = it.el.height;
      const h = H * (h0 + (h1 - h0) * it.hr) * (1 - 0.35 * it.depth);
      const v = 0.78 - 0.4 * (1 - it.depth);
      wrap((x) => it.el.draw(g, rng, { x, y: H * 0.12, h, v, u }), it.x, H * 0.4);
    }
  } else {
    const baseY = H * groundFrac;
    for (const it of items) {
      const [h0, h1] = it.el.height;
      const h = baseY * (h0 + (h1 - h0) * it.hr) * (1 - 0.3 * it.depth);
      const v = 0.85 - 0.5 * (1 - it.depth);
      wrap((x) => it.el.draw(g, rng, { x, y: baseY - H * 0.01 * it.depth, h, v, u }), it.x, H * 0.4);
    }
    const band = tileset.understory ?? 0.1;
    if (band > 0) {
      // Ragged understory: overlapping bushes of varying size, no flat-topped slab (that read as boxes).
      g.fillStyle = gray(0.32); g.fillRect(0, baseY + H * band * 0.1, W, H);
      for (let i = 0; i < W / 10; i++) {
        const x = rng() * W, big = rng() < 0.15 ? 1.8 : 1, r = H * band * (0.25 + 0.55 * rng()) * big;
        wrap((xx) => blob(g, xx, baseY - H * band * 0.1 - rng() * H * band * 0.6 * big, r, r * (0.55 + 0.3 * rng()), 0.28 + 0.28 * rng()), x, r);
      }
    }
  }

  const src = g.getImageData(0, 0, W, H).data;
  const data = new Uint8Array(W * H * 4);
  let m = 0, n = 0;
  for (let i = 0; i < src.length; i += 4) if (src[i + 3] > 200) { m += src[i]; n++; }
  const mean = n ? Math.round(m / n) : 90;
  for (let y = 0; y < H; y++) {
    const s = y * W * 4, d = (H - 1 - y) * W * 4;
    for (let x = 0; x < W * 4; x += 4) {
      const a = src[s + x + 3];
      if (a < 20) { data[d + x] = data[d + x + 1] = data[d + x + 2] = mean; }
      else { data[d + x] = src[s + x]; data[d + x + 1] = src[s + x + 1]; data[d + x + 2] = src[s + x + 2]; }
      data[d + x + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = anisotropy; tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

/** @private */
function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  throw new Error('backdrop: no canvas available');
}
