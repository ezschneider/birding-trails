/**
 * Clearings where the canopy opens and light shafts fall. Positions are relative to the trail
 * (trailT 0..1 along it, `along`/`side` in metres) so they follow the terrain; viewpoints reuse them.
 */
export const CLEARINGS = [
  { trailT: 0.1, along: 8, side: 6, radius: 7 },
  { trailT: 0.33, along: 0, side: -7, radius: 6 },
  { trailT: 0.6, along: 10, side: -4, radius: 9 },
  { trailT: 0.9, along: 0, side: 6, radius: 6 },
];

/**
 * Atlantic Forest, early morning: low golden sun, green-tinged haze pooling in the valley,
 * soft contrast. Mid-morning (timeOfDay.value 1) is higher, whiter and clearer.
 * Preset schema: src/engine/atmosphere/state.js.
 */
export default {
  sun: { azimuth: 62, elevation: 15, color: '#ffdcaa', intensity: 3.0 },
  hemi: { sky: '#b8d4c0', ground: '#5a6e44', intensity: 1.55 },
  sky: {
    top: '#5f8fb4',
    mid: '#9fbfbc',
    sunGlow: { color: '#ffd9a0', intensity: 0.7, size: 1.0 },
    ridges: [
      { height: 0.1, amplitude: 0.1, frequency: 3.2, color: '#9bbab3', seed: 3.0 },
    ],
  },
  fog: {
    color: '#9dbdb6',
    density: 0.0062,
    heightFalloff: 0.09,
    baseHeight: -4,
    haze: 0.0010,
    sunScatter: 0.3,
    sunColor: '#ffe6c0',
  },
  shadows: { distance: 45 },
  shafts: { intensity: 0.5, color: '#ffe0a8', height: 26, tilt: 28, perSpot: 2, spots: CLEARINGS },
  particles: { intensity: 1, color: '#f6f2d6', size: 0.03, count: 600 },
  grade: { exposure: 1.0, saturation: 0.98, contrast: 0.94, tint: '#fff8ec', lift: '#0b1a12' },
  wind: { direction: 50, speed: 0.55, gust: 0.4 },
  canopy: { shade: 0.3, scale: 0.13, speed: 0.012, pool: 0.55, shadowAware: true, shadowAwareScale: 0.35 },
  timeOfDay: {
    value: 0,
    late: {
      sun: { elevation: 48, color: '#fff1d6', intensity: 3.4 },
      sky: { top: '#4f86bd', mid: '#a8c8d2' },
      fog: { color: '#b4d0cb', density: 0.008, sunColor: '#fff0d0' },
      shafts: { intensity: 0.3 },
      grade: { saturation: 1.02, tint: '#fffaf0' },
    },
  },
};
