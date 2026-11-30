# Adding a trail

Checklist (validated by scaffolding a throwaway flat trail from scratch; the minimal version is ~100 lines in 5 files):

1. Create `src/trails/<id>/` with `index.js` exporting the trail contract (default export):

   | key | required | notes |
   | --- | --- | --- |
   | `id`, `titleKey` | yes | `id` = folder = URL hash (`#/<id>`) = `public/trails/<id>/`; `titleKey` is an i18n key |
   | `buildTerrain(ctx)` | yes | see below |
   | `buildFlora(ctx, terrain)` | yes | `ctx = { quality, stationClearance }`; see "Flora contract" |
   | `atmosphere` | yes | preset object, every key optional (schema in `engine/atmosphere/state.js`; `{}` works) |
   | `audio` | yes | data preset, every key optional (`{}` = engine defaults, see `engine/audio/index.js`) |
   | `viewpoints` | yes | 6 entries, used as the screenshot set (`?view=N`) |
   | `dataUrl` | yes | `'trails/<id>/photos/birds.json'` (relative to `public/`) |
   | `fauna` | no | `{ [modelId]: (rng) => Animal }`, see "Fauna kit" |
   | `backdrop`, `stationStyle`, `corridor` | no | see "Backdrop" / "Photo stations" |

2. Register it in `src/trails/index.js` (the engine never imports it; `main.js` and the home screen read the registry):

   ```js
   { id: '<id>', titleKey: 'trails.<camelId>.title', cover: 'trails/<id>/cover.jpg',
     dataUrl: 'trails/<id>/photos/birds.json', load: () => import('./<id>/index.js') },
   ```

   The `load` call makes the trail its own Vite chunk: opening another trail never fetches it (verify in the build output:
   `dist/assets/<id>-*.js`).
3. Add `trails.<camelId>.title` (and any other visitor text) to `src/i18n/pt-BR.js`. Visitor-facing strings live only there.
4. Create `public/trails/<id>/photos/birds.json` (fields below), then generate placeholder images and the cover for every
   entry whose file is missing (run it where Node exists, i.e. in Docker; it only creates missing files):
   `docker compose run --rm build node scripts/make-placeholders.mjs`. Real photos go in `photos/`, songs in `songs/`
   (`public/trails/<id>/songs/<song>.mp3`, optional). `npm run build` then also writes `photos/exif.json` and `photos/thumbs/`
   (see EXIF below); thumbnails are required by the scene, so run the build (or `npm run thumbs`) before opening the trail
   from a clean checkout.
5. Verify: `docker compose run --rm build`; `docker compose up -d dev`; open `#/<id>`, `#/<id>?station=1`,
   `#/<id>?station=N&open=1` and `#/<id>?view=1..6`. The home screen must show one more card.

## Trail terrain: required shape

`buildTerrain(ctx)` is called once and must return an object with at least `heightAt`, `trailCurve`, `trail`, `water`, `bounds`
and `meshes` (`groundAt` and `colorAt` are strongly recommended). **`water` is always required even without a stream**: station
placement calls `terrain.water.streamDistance`, so a dry trail returns `createWater([])` (empty bodies, `Infinity` distances).
`crossing`, `surface` and `lodFocus` are optional.

### Composing it
Compose it from the engine terrain kit (`src/engine/terrain/`):

```js
const trail = createTrail(points, rawHeightAt, { width, falloff });        // trail.js
const stream = createStream({ points, width, rawHeightAt });               // water.js (or createLagoon)
const water = createWater([stream]);
const crossing = buildCrossing(trail, stream, { type: 'bridge' });         // crossing.js ('stones' also)
const heightAt = makeHeightSampler(rawHeightAt, { trail, water, decks: [crossing?.deck] });
return { heightAt, groundAt: heightAt.ground, trailCurve: trail.curve, trail, water, crossing, bounds,
  meshes: [...water.meshes, crossing.mesh] };   // crossing is null without a stream: guard crossing?.mesh
```

`heightAt` includes walkable decks; `groundAt` (= `heightAt.ground`) is the bare terrain used for the visible mesh, planting
and stations. A flat trail is just `rawHeightAt = () => 0` with `createTrail` and `createWater([])`.

`world.js` builds the ground via `buildTerrainMesh(heightAt, bounds, { quality, colorAt })`,
adds `meshes`, calls `water.update(elapsed)` every frame and uses `heightAt` for collision.

## Viewpoints

`{ position, target, relative? }`, six per trail. With `relative: true`, `y` is an offset above `heightAt`. They are evaluated
when the module loads, so a viewpoints file typically calls `buildTerrain()` again (or derives points from `trailCurve.getPointAt(u)`).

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

### Flora contract

`buildFlora(ctx, terrain)` returns an `Object3D[]` (the layers' `group`s) with extra properties the world uses:
`update(cameraPosition)` (per-frame LOD/culling), `colliders: {x, z, radius}[]` (may be empty), `dispose()`
(and optionally `setQuality(q)`). Always respect `ctx.stationClearance` in the `avoid` callbacks. Smallest working example:
one `createSpecies` + `scatter` + `toInstancedMeshes` per generator (grass tuft, rock) with `createFloraMaterial({ vertexColors: true })`.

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

### Textured foliage (leaf atlas) - use this for canopy, fronds and leaves

Solid-colour leaf polygons read as flat paper at distance. Prefer the atlas path:

```js
const atlas = createLeafAtlas({ quality });                    // once per trail; 2048/1024/512 px, mipmapped sRGB, alpha
const mat = createFoliageMaterial({ atlas, translucency: 0.3, underside: { color: 0xcfe0cf } });
const crownMat = createFoliageMaterial({ atlas, softNormals: true }); // for crown clusters (spherical normals)
forEachFoliageMaterial(mat, (m) => applyWind(m, { weight: 'attribute' })); // patches material AND its depth material
```

- `createLeafAtlas({quality, size, seed, anisotropy})` - tiles: `oval, ovalB, palmate, pinnate, strap,
  cluster0..2, clusterFine, twig, solid`. The texture is a shade mask multiplied by vertex colours (hue stays
  yours). `tileRect(name)`, `ATLAS_TILE_NAMES` expose the fixed layout, so no atlas instance is needed to build UVs.
- Geometry opt-in: pass `atlas: {tile}` (tile name or list) to `createLeaf` (palmate = one fan card),
  `createRosette`, `createFern`/`createFernCrown` (`frond.atlas`), `createPalm` (pinnate ribbons: `pinnaLength` =
  half width, `pinnaCount`/`leafletCount` = ribbon count) and `createBranchingTree` (`atlas` or `leaf.atlas`).
  Atlas geometry is single-sided (no mirrored back faces); use a DoubleSide material. Bark/rachis tubes sample
  the opaque `solid` tile, so a whole tree can use one atlas material. Without `atlas` nothing changes.
- `createCrownCluster(rng, {radius, height, cardCount, cardSize, tile, color, tipColor, outward, softNormals})`:
  volumetric canopy crown from crossed cluster cards, dark inside / light on top, spherical soft normals. In a tree:
  `createBranchingTree(rng, {leaf: {cluster: {radius, cardCount}}})`. Crowns need `softNormals: true` materials.
  Typical: 40-60 cards per crown near, 12-20 far, 3-5 as impostor.
- `createFoliageMaterial({atlas, alphaTest=0.5, side, translucency, alphaToCoverage=true, underside, softNormals, lambert})`:
  cutout (no blending/sorting), alpha-to-coverage under MSAA, and `material.userData.depthMaterial` (map + alphaTest)
  so shadows have holes. `toInstancedMeshes` assigns it as `customDepthMaterial`; wind/moss/fog go through
  `forEachFoliageMaterial`. Lower `alphaTest` (0.35) if distant leaves thin out in the mip chain.

LOD in `toInstancedMeshes`: per cell, levels near -> far -> impostor -> culled
(`createSpecies({farParams, lodDistance, impostorParams, impostorDistance, cullDistance})`), centre-distance based with
6% hysteresis, flags written only on change, impostors never cast shadows. Call
`layer.setDistanceScale(QUALITY_DISTANCE_SCALE[q], QUALITY_LOD_SCALE[q])`; `layer.visibleInstances` is a cheap metric.

## Photo stations (`src/engine/gallery/`)

### Animal viewing spots, info card and framed print

Each `birds.json` entry becomes a station. Entries with a `model` that exists in the trail's `fauna` map get an **animal
station**: a rustic stake with a binoculars emblem ("observation spot") on the trail edge, and the animal 3-5 m away at its
habitat place (canopy/understory: on a procedural branch 2.5-4 m up; trunk: on a trunk; ground: on leaf litter beside a
low log; water: on a low perch at the bank). A soft glowing ring on the ground and a halo behind the animal are the
from-a-distance cue. Entries without a model (or when the trail has no `fauna`) keep the old board.

```js
// src/trails/<id>/index.js
fauna: { 'seven-colored-tanager': (rng) => animal },  // animal = { object, height, length, perch, displayScale, update(dt, time, cameraPos), dispose() }
```

`object` has its origin at the contact point (feet on the perch / belly on the ground) and faces +Z; `displayScale` is applied
by the gallery. Within ~6 m of a spot the **info card** ("ficha") slides in (side panel; bottom sheet at <= 520 px) and E / tap on
its button opens the **framed print**: white mat with a thick right border (below the photo at <= 520 px) that carries the camera
data. Station data keeps its shape for the tour: `x, z, centerY` = look-at point (the animal), `view` = where the visitor
stands, `spot` = marker position, `animal` = placement details.

`public/trails/<id>/photos/birds.json` fields (keys in English, values in Portuguese):

| key | notes |
| --- | --- |
| `id`, `file`, `commonName`, `scientificName` | required (`file` is a name inside `photos/`) |
| `location`, `date` (YYYY-MM-DD), `song` (file in `songs/`, or empty), `note` | optional text |
| `habitat` | `ground`, `understory`, `trunk`, `canopy`, `water`, `clearing`, `open-field` or `sky` (unknown values fall back to `ground`); picks the station recipe and the animal perch |
| `kind` | optional: `bird` (default), `reptile`, `mammal`, `amphibian`, `fish`, `insect`; icon and label on the card and in the notebook |
| `model` | optional: id in the trail's `fauna` map |
| `perchFruit` | optional boolean: hangs dark purple fruit clusters (juçara-like) from the branch perch of a canopy animal |
| `conservation` | optional, e.g. `"Pouco preocupante (IUCN)"` |
| `facts` | optional string[]: short curiosities listed on the card |
| `camera` | optional object (`camera, lens, focalLength, aperture, shutter, iso, dateTaken`) that overrides the EXIF value field by field |

**EXIF**: `scripts/exif.mjs` (`npm run exif`, also the first step of `npm run build`; uses `exifr` 7.1.3) reads every photo listed in
each `birds.json` and writes `photos/exif.json` keyed by file name: `camera` (friendly name, e.g. "Sony α6700"; unknown bodies
fall back to "MAKE MODEL"), `lens`, `focalLength` ("379 mm"), `aperture` ("f/6.3"), `shutter` ("1/2000 s"), `iso` ("ISO 1250"),
`dateTaken`. Only these fields are copied: GPS data is never read. Commit `exif.json`; photos without EXIF (placeholders) simply get
no camera rows in the print.


`world.js` loads nothing itself: `main.js` fetches `trail.dataUrl` (birds.json) and passes `birds` to `createWorld`.
`planStations({terrain, birds, atmosphere})` places one station per bird in trail order (evenly spaced between 8% and 92%
of `trail.length`, with jitter) by `habitat`, using only terrain (`sampleTrail`, `distanceToTrail`, `water.bodies[].polyline`,
`water.streamDistance`, `groundAt`, `crossing.deck`; the `water` bird snaps to the nearest bank, so it may take a slot out of
order). Trail-specific hooks:

- `ctx.stationClearance` (passed to `buildFlora`): `{x, z, radius}[]` discs (frame, sight line, visitor spot) that plants
  must avoid. Respect it in `avoid` callbacks (the Atlantic Forest does so in `flora/env.js`: `blocked` and `viewD`).
- `trail.stationStyle` (optional): `'rustic' | 'floating'` or `{ style, byHabitat: {canopy: 'floating'}, wood: 0x4a3322 }`.
  Default: wooden post/frame for low habitats, a snag trunk for `trunk`, a floating frame for `canopy`/`sky`.
- Clearings for the `clearing` habitat come from `trail.atmosphere.shafts.spots`.
- Thumbnails: `scripts/thumbs.mjs` writes `photos/thumbs/<file>` (800 px wide); the scene only loads those, the full photo
  loads when the overlay opens. Photos keep their natural aspect ratio everywhere.
- Debug URL params: `?station=N` (camera in front of station N), `&open=1` (overlay), `&notebook=1` (field notebook),
  `&clean=1` (hide the UI), `?view=N` (viewpoint N).
- **Orbit shots**: `?station=N&orbit=<deg>&orbitDist=3&orbitElev=8` puts the camera on a circle around the animal (`deg` = azimuth,
  `orbitDist` metres, `orbitElev` degrees). `window.__setOrbit({deg, dist, elev})` re-poses it live; `scripts/shots.mjs` uses it to write
  `shots/<id>/station-N-orbit/` (6 azimuths + a low and a high shot) for every station that has a `model` (`ORBIT=0` skips).
  Check each new model with these before shipping.

## Adaptive terrain (`terrain/adaptive.js`, `heightfield.js`)

`world.js` calls `buildTerrainMesh(ground, bounds, { quality, colorAt, focus: terrainFocus(terrain) })`. The mesh is made of
8 m blocks whose resolution depends on the distance to the trail (`terrain.trail.polyline`, full detail within 25 m, 0.5 m
spacing on `high`) and to water (`terrain.water.streamDistance`, within 6 m); rings at 45 / 70 / 110 m use 1 / 2 / 4 m and
the rest 8 m. Seams are crack-free (the finer block edge snaps to the coarser one). Trails need nothing: extra detail
spots can be listed in `terrain.lodFocus = [{ distance: (x, z) => metres, radius }]`. `mesh.userData.triangles` has the count
(atlantic-forest, `high`: ~820k -> ~230k). Pass `segments` to get the old uniform grid.

## Detail zones (`terrain/zones.js`, `scatter.js`)

The visitor stays within ~15 m of the trail, so cost goes where they can see it:

```js
const zones = createZones(trail);                       // near 0-15 m, mid 15-40 m, far > 40 m (override: {nearMax, midMax})
zones.zoneAt(x, z);                                     // 'near' | 'mid' | 'far' ; zones.zoneIndexAt -> 0|1|2 ; zones.distance(x, z)
const transforms = scatter({ ..., zones, zoneDensity: { near: 1, mid: 0.3, far: 0 } });   // per-species multipliers, tags t.zone
const layer = toInstancedMeshes(species, transforms, mat, { zoneLod: ZONE_LOD });         // mid instances: far/impostor geometry only
// or compose manually: densityAt: zones.densityAt({ near: 1, mid: 0.3, far: 0 }, baseDensityFn)
```

`count` in `scatter` is spread over all `bounds`; size it for the near+mid area. A species without far geometry shows its near
mesh in the mid zone. `zoneLod` splits cells per minimum level (a few more draw calls); `far` is normally 0 density.

## Backdrop (`flora-kit/backdrop.js`)

Painted forest wall for everything beyond the mid zone: one draw call per layer, no per-frame cost. Each layer is a ring of
quads at a minimum distance from the trail that follows the terrain, textured with a generated grey-scale silhouette strip
(trunks, crowns, palms, tree ferns, lianas; alpha cutout). `tint` multiplies it and the scene fog gives atmospheric perspective,
so make nearer layers darker. `kind: 'canopy'` makes a hanging crown band above the visitor.

```js
// in the trail definition (src/trails/<id>/index.js); world.js builds it
backdrop: {
  seed: 5, tileset: 'rainforest',                  // or 'savanna' or a custom { id, wall: [...], canopy: [...] } (see backdropPaint)
  wind: { strength: 0.6 },                         // optional sway via applyWind (uv.y weight); default off
  layers: [
    { distance: 45,  height: 38, tint: 0x1d3322, density: 1 },
    { distance: 70,  height: 55, tint: 0x28442f, density: 1 },
    { distance: 110, height: 80, tint: 0x375a43, density: 0.9 },
    { distance: 55,  height: 26, tint: 0x16281b, kind: 'canopy', baseY: 16 },
  ],                                               // omitted -> DEFAULT_BACKDROP_LAYERS
}
```

Or call `createBackdrop({ trail, heightAt, layers, seed, tileset, quality, wind })` yourself and `scene.add(result.group)`.
A custom tileset element is `{ weight, height: [minFrac, maxFrac], draw(ctx, rng, {x, y, h, v, u}) }` painting grey-scale with
the `backdropPaint` helpers (`crown`, `trunk`, `frond`, `liana`, `blob`).

## Fauna kit (`src/engine/fauna-kit/`)

Procedural animals instead of floating frames: a few child meshes (no skinning, 5-7 draw calls), vertex colours plus a small
generated skin texture, shared fog/tone-mapping through the normal material patch. Import from `fauna-kit/index.js`.

```js
// trail contract (optional): src/trails/<id>/fauna/index.js, wired as `fauna` in the trail definition
export default {
  'my-bird': (rng) => animate(createPasserine(rng, { colors: {...}, posture: 35 }), { seed: Math.floor(rng() * 1e6) }, { displayScale: 1.6 }),
  'my-lizard': (rng) => animate(createLizard(rng, { tailLength: 0.7 }), { seed: 3 }),
};
```

- `createPasserine(rng, params)`: body, head (with beak/eyes), tail, two wings, eyelids. Params: `size, posture, body{}, head{}, tail{}, wing{},
  legHeight, sheen, roughness, colors{head, headDark, collar, mantle, rump, breast, belly, flank, vent, wing, wingEdge, tail, tailEdge, beak, leg, eyeRing}`.
  Optional extras: `bands[{color,t0,t1}]` (ventral colour bands), `mask{color,z0,z1,height,y}` (eye-stripe ribbon), `tailTip{color,from}`, `backShift`,
  `head.beakStart/segments`.
- `createToucan(rng, params)`: `createPasserine` plus a large two-coloured bill child of the head (`bill{length,depth,width,drop,upper,lower,culmen,tomium,base}`).
  Idle presets add `tailAmp/tailHold/wingAmp/wingHold`, `bobInterval` (body bob) and `tossInterval` (bill toss).
- `createLizard(rng, params)`: trunk + limbs, bendable tail, head, jaw, eyes, forked tongue. Params: `size, bodyWidth/Height/Length, tailLength, headSize,
  limbSplay, colors{base, cream, iris, tongue}`.
- `createIdleAnimator(animal, preset)` / `animate(base, preset, {displayScale})`: mostly still, randomised and seeded idle behaviour (bird: breathing,
  head snaps, blinks, tail flick, wing shuffle, weight shift, rare hop-turn; lizard: slow breathing, head raise, tongue flicks, tail sweep, rare step;
  both glance at the visitor within `glanceDistance`). Allocation-free, frame-rate independent.
- Animal interface: `{ object (origin = contact point, facing +Z), height, length, perch, displayScale, update(dt, time, cameraPos), dispose() }`.
- Debug: `#/<trail>?fauna=<modelId>&angle=90&elevation=10&dist=1&seed=1&shift=0,0.04,0.05` shows one model on a neutral spot with a frozen camera;
  `scripts/fauna-shots.mjs` takes screenshots; `scripts/test-fauna-idle.mjs` checks the animators headlessly.

## Topo mode (paper map)

The engine can render any trail as a topographic map and blend it into the real scene. All of it is generic: no per-trail data
except an optional `surface.trailArc` (below). Code: `src/engine/shaders/topo.js`.

- `topoUniforms.uTopoMix` (0 = normal, 1 = paper map). Drive it with `atmosphere.setTopoMix(m)`, which also fades the sky dome,
  background, fog, light shafts and particles to flat paper. Fog density and the terrain/foliage shaders read the shared uniform.
- Other uniforms: `uContourStep` (metres between lines, default 2; every 5th line is an index contour), `uTopoTrail` (0/1: draw the
  trail as a dashed ink line, for the pre-rendered `topo.webp`), `uTopoLine` (thin px, index px, hillshade <= 0.08, trail px),
  `uTopoPaper / uTopoContour / uTopoInk / uTopoStream` (display-space colours, defaults from the landing design tokens).
- `applyTopo(groundMaterial)` on the terrain material (any order relative to `applyGroundSurface` / `applyWind`): flat paper, contours
  from world height with constant screen width, trail band left paper. `applyTopo(waterMaterial, { kind: 'water' })`: flat stream blue.
- `applyTopoFoliage(material)` on every flora, spot and fauna material: instances dissolve and shrink to their base at mix 1 and grow
  back in progressively (per-instance threshold) as the mix goes to 0. Idempotent, chain-safe.
- Optional `surface.trailArc(x, z)` (metres along the trail, e.g. `trail.projectToTrail(x, z).t * trail.length`) gives the dashed
  trail line its dash phase; without it the in-shader trail line is solid.

## Map card and dive ("entrar no mapa")

Generic, nothing to write in the trail folder: it only needs `terrain.trail` (polyline) and the stations. Code: `src/engine/transition/`.

- `world.setTopoMix(m)` wires `uTopoMix` into terrain, water, every flora / backdrop / station / fauna material (`src/engine/topo-scene.js`,
  also for objects added later; opt out with `object.userData.noTopo = true`), the atmosphere and the vegetation dissolve.
- **Map image**: `scripts/topo.mjs` renders `#/<id>?topo=1` (overhead camera from `buildTopoLayout`) and writes
  `public/trails/<id>/topo.webp` (2400x1500, north arrow and scale bar composited) and `topo-path.json`
  (`{viewBox, path, stations:[{x,y}], framing}`); run it with the `shots` container (see the script header). Re-run after changing terrain.
  Register both in `src/trails/index.js` (`topo`, `topoPath`).
- **Dive**: `createMapDive(world, {framing, trailhead?, viewpoint?})` flies from the framing (pixel-matched to `topo.webp`, `object-fit: cover`)
  to the trailhead in ~1.8 s; `reduced` (prefers-reduced-motion or low quality) only crossfades. `main.js` exports
  `enterTrailFromMap(entry, plateEl, station?)` (View Transitions, shared name `trail-map`, FLIP fallback); `goTrail` already calls it
  when the card is on screen, so the landing needs no extra hook. Back ("voltar", Esc on the intro) plays the flight in reverse.
- Debug: `?transition=0..1&cover=0` freezes the dive (`window.__dive.set(p)`), `?topo=1[&contour=m]` the map render.
  `scripts/transition-shots.mjs` writes `shots/transition-*.png` and `shots/topo-check.png`; `scripts/test-dive.mjs` is the e2e check.
- Look by `uTopoMix`: 1 = paper map (contours, dashed ink trail, `--saira` station dots, stream blue); 1 to 0.7 = watercolour washes
  (green forest, ochre trail) bloom; 0.6 to 0 = washes deepen into the real terrain while contours and ink fade. Call
  `setTopoStations(stations)` (`{x, z}[]`, max 16) so the dots are drawn; the dashed trail needs `surface.trailArc`.
