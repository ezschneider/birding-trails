import { createPasserine, createToucan, createLizard, animate } from '../../../engine/fauna-kit/index.js';

/**
 * Atlantic Forest fauna models: `{ [modelId]: (rng) => Animal }`, referenced by `birds.json` entries (`model`).
 * Real-world scale; `displayScale` is applied by the gallery (small birds are shown larger so they read from the walkway).
 */

/** Saira-sete-cores (Tangara seledon), about 13.5 cm. Colours follow the field photo. */
const TANAGER = {
  size: 1,
  posture: 40,
  body: { length: 0.082, width: 0.04, depth: 0.04 },
  head: { radius: 0.0136, beakLength: 0.0105, beakDepth: 0.0042, beakWidth: 0.0038 },
  tail: { length: 0.072, width: 0.026, lift: 10 },
  sheen: 0,
  roughness: 0.58,
  colors: {
    head: '#27b9a8', headDark: '#0b1a1c', collar: '#a9d825', mantle: '#020204', rump: '#ff9a0c',
    breast: '#2468de', belly: '#2d9ce8', flank: '#1f78e6', vent: '#6cc4e4', wing: '#020306', wingEdge: '#22b4d0',
    tail: '#020306', tailEdge: '#1f8f86', beak: '#3a4350', leg: '#3c3e46', eyeRing: '#9fd9d0',
  },
};

/** Araçari-de-bico-branco (Pteroglossus aracari), about 43 cm with the tail. */
const ARACARI = {
  size: 1,
  posture: 62,
  body: { length: 0.15, width: 0.078, depth: 0.072 },
  head: { radius: 0.031 },
  tail: { length: 0.17, width: 0.07, lift: 8, ventMix: 0.05, thickness: 0.007, profile: [[0, 0.5, 1], [0.25, 0.72, 1], [0.6, 0.92, 0.9], [0.85, 1.0, 0.8], [1.0, 0.7, 0.6]] },
  wing: { length: 0.095, width: 0.03, thickness: 0.011 },
  backShift: 1.1,
  legHeight: 0.075,
  sheen: 0,
  roughness: 0.55,
  bands: [{ color: '#e0121a', t0: 0.4, t1: 0.7, edge: 0.012 }],
  bill: { length: 0.175, depth: 0.04, width: 0.034, drop: 0.009 },
  colors: {
    head: '#0b0b0e', headDark: '#050507', collar: '#0c0c0f', mantle: '#0a0a0d', rump: '#a3161a',
    breast: '#ffd400', belly: '#fcd000', flank: '#d9b400', vent: '#c7c42a', wing: '#0e1210', wingEdge: '#26332c',
    tail: '#394640', tailEdge: '#4c5a52', beak: '#17130f', leg: '#5c6a58', eyeRing: '#3b4147',
  },
};

/** Lavadeira-mascarada (Fluvicola nengeta), about 15 cm. */
const WATER_TYRANT = {
  size: 1,
  posture: 50,
  body: { length: 0.078, width: 0.034, depth: 0.036 },
  head: { radius: 0.0135, beakLength: 0.016, beakDepth: 0.0036, beakWidth: 0.0034, beakStart: 0.8, segments: 24 },
  tail: { length: 0.058, width: 0.034, lift: 6, ventMix: 0, thickness: 0.0045, profile: [[0, 0.6, 1], [0.3, 0.85, 1], [0.7, 1.0, 1], [1.0, 1.0, 0.9]] },
  wing: { length: 0.046, width: 0.017, thickness: 0.006 },
  legHeight: 0.045,
  sheen: 0,
  roughness: 0.8,
  featherContrast: 0.05,
  mask: { color: '#0a0a0c', z0: 0.003, z1: 0.0285, height: 0.0013, y: 0.0121 },
  tailTip: { color: '#f4f2ec', from: 0.84 },
  colors: {
    head: '#f6f4ee', headDark: '#d8d4cc', collar: '#f0eee8', mantle: '#8d867f', rump: '#cfcbc4',
    breast: '#f7f5ef', belly: '#faf8f3', flank: '#d6d5d1', vent: '#f3f1ea', wing: '#3d322c', wingEdge: '#85796f',
    tail: '#0c0b0c', tailEdge: '#191718', beak: '#0e0d0e', leg: '#141214', eyeRing: '#dedbd3',
  },
};

/** Plain brown passerine for birds without a dedicated model. */
const GENERIC = { size: 1, sheen: 0 };

const seedOf = (rng) => Math.floor(rng() * 1e6) + 1;

export default {
  'seven-colored-tanager': (rng) => animate(createPasserine(rng, TANAGER), { seed: seedOf(rng), activity: 1, glanceDistance: 5 }, { displayScale: 2 }),
  tegu: (rng) => animate(createLizard(rng, { tailLength: 0.9 }), { seed: seedOf(rng), glanceDistance: 4 }, { displayScale: 1.2 }),
  'black-necked-aracari': (rng) => animate(createToucan(rng, ARACARI), {
    seed: seedOf(rng), activity: 0.9, glanceDistance: 6, maxYaw: 1.5, headInterval: [0.4, 2.2],
    tailInterval: [4, 11], tailAmp: 1.1, tailHold: [0.9, 2.2], tossInterval: [9, 22], breathRate: 1.1,
  }, { displayScale: 1.6 }),
  'masked-water-tyrant': (rng) => animate(createPasserine(rng, WATER_TYRANT), {
    seed: seedOf(rng), activity: 1.3, glanceDistance: 5, tailInterval: [0.9, 3.2], tailAmp: 1.6, tailHold: [0.1, 0.18],
    wingInterval: [1.8, 5.5], wingAmp: 2.2, wingHold: [0.15, 0.3], hopInterval: [5, 14], bobInterval: [6, 16],
  }, { displayScale: 2 }),
  'generic-passerine': (rng) => animate(createPasserine(rng, GENERIC), { seed: seedOf(rng) }, { displayScale: 1.6 }),
};
