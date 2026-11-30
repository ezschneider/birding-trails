import { createPasserine, createLizard, animate } from '../../../engine/fauna-kit/index.js';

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

/** Plain brown passerine for birds without a dedicated model. */
const GENERIC = { size: 1, sheen: 0 };

const seedOf = (rng) => Math.floor(rng() * 1e6) + 1;

export default {
  'seven-colored-tanager': (rng) => animate(createPasserine(rng, TANAGER), { seed: seedOf(rng), activity: 1, glanceDistance: 5 }, { displayScale: 1.6 }),
  tegu: (rng) => animate(createLizard(rng, { tailLength: 0.9 }), { seed: seedOf(rng), glanceDistance: 4 }, { displayScale: 1 }),
  'generic-passerine': (rng) => animate(createPasserine(rng, GENERIC), { seed: seedOf(rng) }, { displayScale: 1.6 }),
};
