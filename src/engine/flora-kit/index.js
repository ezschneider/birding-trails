/**
 * Flora kit: biome-agnostic procedural plant generators (pure functions
 * `(rngOrSeed, params) => BufferGeometry`). Every geometry is indexed with `position`,
 * `normal`, `uv`, `color` and `aWindWeight` (0 base/trunk .. 1 tips; see builder.js).
 * Never import from src/trails/ here.
 */
export { createLeaf, addLeaf } from './leaf.js';
export { createRosette } from './rosette.js';
export { createFern, createFernCrown, addFrond } from './fern.js';
export { createPalm } from './palm.js';
export { createBranchingTree } from './branching-tree.js';
export { createGrassTuft } from './grass.js';
export { createLiana } from './liana.js';
export { createLitterPatch, createGroundCluster } from './ground-cover.js';
export { createRock } from './rocks.js';
export { makeVariants, createSpecies, QUALITY_DISTANCE_SCALE, QUALITY_LOD_SCALE } from './variants.js';
export { createFloraMaterial } from './material.js';
export { createFoliageMaterial, forEachFoliageMaterial } from './foliage-material.js';
export { createLeafAtlas, tileRect, resolveTile, tileU, tileV, ATLAS_TILE_NAMES } from './leaf-atlas.js';
export { createCrownCluster, addCrownCluster } from './crown.js';
export { MeshBuilder, toRng } from './builder.js';
export { createBackdrop, backdropPaint, BACKDROP_TILESETS, DEFAULT_BACKDROP_LAYERS } from './backdrop.js';
