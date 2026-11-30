import { buildTerrain } from './terrain.js';
import { buildFlora } from './flora/index.js';
import atmosphere from './atmosphere.js';
import audio from './audio.js';
import viewpoints from './viewpoints.js';
import fauna from './fauna/index.js';
import backdropTileset, { ridgeTileset } from './backdrop-tileset.js';

export default {
  id: 'atlantic-forest',
  titleKey: 'trails.atlanticForest.title',
  buildTerrain,
  buildFlora,
  atmosphere,
  audio,
  viewpoints,
  // Procedural animal models for the photo stations (see engine/fauna-kit).
  fauna,
  // Painted forest wall beyond the mid zone (>40 m from the trail): nearer layers darker, fog lightens the far ones.
  backdrop: {
    seed: 7, tileset: backdropTileset, wind: { strength: 0.5 },
    layers: [
      { distance: 44, height: 36, tint: 0x4d6e55, density: 1.3 },
      { distance: 68, height: 52, tint: 0x587a62, density: 1.5, tileset: ridgeTileset },
      { distance: 105, height: 76, tint: 0x668a70, density: 1.5, tileset: ridgeTileset },
    ],
  },
  dataUrl: 'trails/atlantic-forest/photos/birds.json',
};
