import { buildTerrain } from './terrain.js';
import { buildFlora } from './flora/index.js';
import atmosphere from './atmosphere.js';
import audio from './audio.js';
import viewpoints from './viewpoints.js';

export default {
  id: 'atlantic-forest',
  titleKey: 'trails.atlanticForest.title',
  buildTerrain,
  buildFlora,
  atmosphere,
  audio,
  viewpoints,
  // Painted forest wall beyond the mid zone (>40 m from the trail): nearer layers darker, fog lightens the far ones.
  backdrop: {
    seed: 7, tileset: 'rainforest', wind: { strength: 0.5 },
    layers: [
      { distance: 44, height: 36, tint: 0x34503b, density: 1 },
      { distance: 68, height: 52, tint: 0x3f6048, density: 1 },
      { distance: 105, height: 76, tint: 0x4d7358, density: 0.9 },
    ],
  },
  dataUrl: 'trails/atlantic-forest/photos/birds.json',
};
