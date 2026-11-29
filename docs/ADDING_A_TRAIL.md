# Adding a trail

1. Create `src/trails/<id>/` with `index.js` exporting the trail contract
   (`id, titleKey, buildTerrain, buildFlora, atmosphere, audio, viewpoints, dataUrl`).
2. Register it in `src/trails/index.js` with a lazy `load: () => import('./<id>/index.js')`.
3. Add strings to `src/i18n/pt-BR.js` and photos/data under `public/trails/<id>/`.

## buildTerrain contract

`buildTerrain(ctx)` returns `{ heightAt, trailCurve, water, bounds, meshes, colorAt? }`.
Compose it from the engine terrain kit (`src/engine/terrain/`):

```js
const trail = createTrail(points, rawHeightAt, { width, falloff });        // trail.js
const stream = createStream({ points, width, rawHeightAt });               // water.js (or createLagoon)
const water = createWater([stream]);
const crossing = buildCrossing(trail, stream, { type: 'bridge' });         // crossing.js ('stones' also)
const heightAt = makeHeightSampler(rawHeightAt, { trail, water, decks: [crossing?.deck] });
return { heightAt, trailCurve: trail.curve, trail, water, bounds, meshes: [...water.meshes, crossing.mesh] };
```

`world.js` builds the ground via `buildTerrainMesh(heightAt, bounds, { quality, colorAt })`,
adds `meshes`, calls `water.update(elapsed)` every frame and uses `heightAt` for collision.

## Viewpoints

`{ position, target, relative? }`. With `relative: true`, `y` is an offset above `heightAt`.

## Flora kit (`src/engine/flora-kit/`)

Biome-agnostic pure generators `(rngOrSeed, params) => BufferGeometry`. Each geometry is indexed
and has `position, normal, uv, color` plus `aWindWeight` (0 = rigid base/trunk, 1 = free tip) for
wind shaders. Thin cards (leaves, fins) ship their own back faces, so a default `FrontSide`
material lights both sides. Import from `flora-kit/index.js`; every param is optional (see JSDoc).

- `createLeaf` - leaf card; `shape` palmate|oval|strap|paddle|blade, length, width, curl, fold, colors.
- `createRosette` - bromeliad/agave rosette; leafCount, length, width, arch, spiral, colors{base,tip,center}.
- `createFern` - one arching pinnate frond; length, pitch, bend, pinnaCount, pinnaLength, colors.
- `createFernCrown` - ground fern clump or tree fern; frondCount, trunkHeight (0 = ground), frond{}.
- `createPalm` - thin trunk + arching pinnate crown; height, leafCount, leafletCount, droop, leafletDroop.
- `createBranchingTree` - recursive tubes; height, trunkRadius, buttress (fin count), levels, branchCount,
  candelabra (Cecropia), leaf{} cards at tips or a `leafCluster(b, tip, dir, rng, wind)` callback.
- `createGrassTuft` - bladeCount, height, width, radius, bend, colors.
- `createLiana` - sagging tube from `from` to `to`; sag, radius, wobble, optional leaves{}.
- `createLitterPatch` / `createGroundCluster` - flat leaf-litter patch / small stemmed leaf cluster.
- `createRock` - noisy icosphere with moss in vertex colours; radius, roughness, flatten, mossAmount.
- `makeVariants(gen, K, params, seed)` and `createSpecies({generator, params, variants, farParams,
  lodDistance, cullDistance})` - K seeded variants plus an optional simplified far LOD.
- `createFloraMaterial({vertexColors, roughness, translucency, lambert})` - plain standard material
  (kept patchable via `onBeforeCompile` for fog/wind).

Placement (`src/engine/scatter.js`):

```js
const transforms = scatter({ bounds, count, rng: seed, heightAt, densityAt, minSpacing,
  avoid: (x, z) => trail.distanceToTrail(x, z) < 2, slopeMax, alignToNormal, scaleRange });
const layer = toInstancedMeshes(species, transforms, createFloraMaterial(), { cellSize: 64 });
scene.add(layer.group);            // every frame: layer.update(camera.position)
```

`toInstancedMeshes` builds one static InstancedMesh per (cell x variant x LOD). Cells give cheap
distance culling at the cost of draw calls (about cells x K); keep K at 2-4, cell size 48-96 m and
use `layer.setDistanceScale(QUALITY_DISTANCE_SCALE[quality])`.
