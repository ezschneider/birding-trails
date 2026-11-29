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
  dataUrl: 'trails/atlantic-forest/photos/birds.json',
};
