import * as THREE from 'three';

/**
 * Atmosphere preset schema (all optional: omitted keys fall back to DEFAULTS, so a biome only lists what differs).
 * Colours are '#rrggbb' strings, angles are degrees. A preset is pure data:
 *
 *  sun:      { azimuth, elevation, color, intensity }   azimuth 0 = +X, 90 = +Z; elevation above the horizon
 *  hemi:     { sky, ground, intensity }
 *  sky:      { top, mid, horizon, ground, sunGlow: { color, intensity, size }, ridges: [{ height, amplitude, frequency, color, seed }] }
 *            (horizon defaults to fog.color so the sky meets the fogged terrain; up to 3 distant ridge silhouettes)
 *  fog:      { color, density, heightFalloff, baseHeight, haze, sunScatter, sunColor }
 *            density = extinction per metre at baseHeight, falling off exponentially with height (1/m)
 *  shadows:  { distance, bias, normalBias }              shadow map size derives from the quality level
 *  shafts:   { intensity, color, height, tilt, perSpot, spots: [{ x, z, radius } | { trailT, along, side, radius }] }
 *  particles:{ intensity, color, size, count }           count = cloud particles at 'high' quality
 *  grade:    { exposure, saturation, contrast, tint, lift }
 *  wind:     { direction, speed, gust }
 *  canopy:   { shade, scale, speed, pool, shadowAware, shadowAwareScale }
 *            filtered-light dapple on the ground (0 shade disables it). shadowAware: when real shadow maps are
 *            active the dapple shade is multiplied by shadowAwareScale so trees do not darken the ground twice.
 *  timeOfDay:{ value: 0..1, late: { ...same keys... } }  value 0 = the base preset (early morning), 1 = `late`
 *            (mid-morning); `late` only lists the overrides.
 */
export const DEFAULTS = {
  sun: { azimuth: 90, elevation: 30, color: '#fff0d0', intensity: 2.0 },
  hemi: { sky: '#cfe0e8', ground: '#4a4a3a', intensity: 0.8 },
  sky: {
    top: '#5f8fc0', mid: '#a9c4d4', horizon: null, ground: null,
    sunGlow: { color: '#ffd9a0', intensity: 1, size: 1 },
    ridges: [],
  },
  fog: { color: '#b8c8c0', density: 0.012, heightFalloff: 0.05, baseHeight: 0, haze: 0.002, sunScatter: 0.5, sunColor: '#ffe0b0' },
  shadows: { distance: 45, bias: -0.0004, normalBias: 0.05 },
  shafts: { intensity: 0.5, color: '#ffe6b0', height: 30, tilt: 28, perSpot: 2, spots: [] },
  particles: { intensity: 1, color: '#fff2c8', size: 0.06, count: 900 },
  grade: { exposure: 1, saturation: 1, contrast: 1, tint: '#ffffff', lift: '#000000' },
  wind: { direction: 60, speed: 0.6, gust: 0.4 },
  canopy: { shade: 0, scale: 0.12, speed: 0.01, pool: 0, shadowAware: true, shadowAwareScale: 0.35 },
  timeOfDay: { value: 0, late: null },
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Deep-merges `over` onto a copy of `base` (arrays and scalars are replaced). */
export function mergeDeep(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const k of Object.keys(over)) out[k] = k in base ? mergeDeep(base[k], over[k]) : over[k];
  return out;
}

const _a = new THREE.Color();
const _b = new THREE.Color();

/** Interpolates numbers and '#' colours across two same-shaped trees; other values snap at t = 0.5. */
function lerpTree(a, b, t) {
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (typeof a === 'string' && typeof b === 'string' && a[0] === '#' && b[0] === '#') {
    return `#${_a.set(a).lerp(_b.set(b), t).getHexString()}`;
  }
  if (isObj(a) && isObj(b)) {
    const out = {};
    for (const k of Object.keys(a)) out[k] = k in b ? lerpTree(a[k], b[k], t) : a[k];
    return out;
  }
  return t < 0.5 ? a : b;
}

/**
 * Resolves a preset at a time of day into a complete flat state (defaults applied).
 * Allocates: call on init and when the time of day changes, never per frame.
 * @param {object} preset
 * @param {number} [time] 0..1 override of preset.timeOfDay.value
 */
export function resolveState(preset, time) {
  const base = mergeDeep(DEFAULTS, preset ?? {});
  const t = Math.min(1, Math.max(0, time ?? base.timeOfDay.value ?? 0));
  const late = base.timeOfDay.late;
  const full = late ? lerpTree(base, mergeDeep(base, late), t) : base;
  if (!full.sky.horizon) full.sky.horizon = full.fog.color;
  if (!full.sky.ground) full.sky.ground = full.fog.color;
  full.timeOfDay = { value: t, late };
  return full;
}
