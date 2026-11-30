import * as THREE from 'three';
import { createRenderer, CAMERA_FAR } from './renderer.js';
import { createBench } from './util/bench.js';
import { buildTerrainMesh, terrainFocus } from './terrain/heightfield.js';
import { createAtmosphere } from './atmosphere/index.js';
import { applyGroundSurface } from './shaders/terrain-surface.js';
import { createDesktopControls } from './controls/desktop.js';
import { planStations, createGallery } from './gallery/index.js';
import { createBackdrop } from './flora-kit/backdrop.js';
import { createAudio } from './audio/index.js';
import { createCorridor } from './controls/corridor.js';
import { createTour } from './controls/tour.js';
import { createFaunaDebugSpot } from './fauna-kit/debug-spot.js';
import { createTouchControls, isTouchPrimary } from './controls/touch.js';
import { createTopoScene } from './topo-scene.js';
import { topoUniforms, setTopoStations } from './shaders/topo.js';

/**
 * Builds a playable world from a trail definition (contract in PROMPT.md section 3).
 * `trail.buildTerrain()` returns { heightAt, trailCurve, water, bounds, meshes[], colorAt? }: extra meshes are added
 * to the scene, `water.update(elapsed)` runs each frame and `heightAt` drives collision.
 * @param {object} trail trail definition
 * @param {HTMLElement} container
 * @param {{view?: number|null, station?: number|null, birds?: object[], fauna?: {id: string, seed?: number, angle?: number, elevation?: number, dist?: number, shift?: number[]}, tourSpeed?: number, quality?: 'high'|'medium'|'low',
 *   bench?: number, dynamicResolution?: boolean, hold?: boolean}} [opts] quality: resolved level (see resolveQuality); bench: seconds of automatic walk to
 *   record (`?bench=1`, result on window.__bench); dynamicResolution: false pins the pixel ratio; tourSpeed: debug time acceleration of the guided tour; view: 1-based viewpoint index to freeze
 *   the camera at; hold: start with the controls / tour suspended (map dive and `?topo=1`, see `world.hold`); station: 1-based station to stand in front of (frozen); birds: the trail's birds.json entries
 * @returns {{controls: ReturnType<typeof createDesktopControls>, frozen: boolean, dispose: () => void,
 *   setTopoMix: (m: number) => void, hold: (on: boolean) => void, ready: () => Promise<void>}} `setTopoMix(m)`: 0 normal look .. 1 paper map
 *   (terrain, water, vegetation dissolve, fog, shafts, sky); `hold(on)`: suspends walking / tour updates so something else can drive the camera;
 *   `ready()`: resolves when shaders are compiled and the station textures loaded; also `camera`, `scene`, `canvas`, `terrain`, `stations`, `trailhead()`, `addUpdate(fn)`
 */
const EYE_HEIGHT = 1.65; // keep equal to the desktop controls' eye height
const trailheadPose = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };

export function createWorld(trail, container, opts = {}) {
  const gfx = createRenderer(container, { quality: opts.quality, dynamicResolution: opts.dynamicResolution });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, CAMERA_FAR[gfx.quality] ?? 600);
  scene.add(camera);

  const terrain = trail.buildTerrain({});
  const ground = buildTerrainMesh(terrain.groundAt ?? terrain.heightAt, terrain.bounds, { quality: gfx.quality, colorAt: terrain.colorAt, focus: terrainFocus(terrain) });
  scene.add(ground);
  for (const m of terrain.meshes || []) scene.add(m);
  // Stations are planned first so the flora can keep clear of them.
  const stations = opts.birds?.length ? planStations({ terrain, birds: opts.birds, atmosphere: trail.atmosphere, fauna: trail.fauna }) : [];
  const stationClearance = stations.flatMap((s) => s.clearance);
  const flora = trail.buildFlora({ quality: gfx.quality, stationClearance }, terrain) || [];
  for (const o of flora) scene.add(o);
  // Optional painted forest wall beyond the scatter zones: `trail.backdrop = {layers, seed, tileset, wind}` (see docs).
  const backdrop = trail.backdrop ? createBackdrop({ trail: terrain.trail, heightAt: terrain.groundAt ?? terrain.heightAt, quality: gfx.quality, ...trail.backdrop }) : null;
  if (backdrop) scene.add(backdrop.group);
  const disposeSurface = terrain.surface ? applyGroundSurface(ground, terrain.surface, { mapSize: gfx.quality === 'low' ? 512 : 1024 }) : null;
  ground.receiveShadow = true;
  for (const m of terrain.meshes || []) {
    if (m.material && !m.material.isShaderMaterial) { m.castShadow = true; m.receiveShadow = true; }
  }
  const preAtmosphere = new Set(scene.children);
  const atmosphere = createAtmosphere({ scene, camera, renderer: gfx.renderer, quality: gfx.quality, preset: trail.atmosphere, terrain });
  for (const o of scene.children) if (!preAtmosphere.has(o)) o.userData.noTopo = true; // sky, shafts, particles and lights follow setTopoMix themselves

  // Height of the RENDERED ground (the tessellated mesh can sit a few cm off the analytic height): build-time only.
  const rayDown = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 400);
  const analytic = terrain.groundAt ?? terrain.heightAt;
  const surfaceAt = (x, z) => {
    rayDown.ray.origin.set(x, analytic(x, z) + 3, z);
    const hit = rayDown.intersectObject(ground, false)[0];
    return hit ? hit.point.y : analytic(x, z);
  };
  const gallery = createGallery({
    scene, stations, trailId: trail.id, groundAt: terrain.groundAt ?? terrain.heightAt, surfaceAt, style: trail.stationStyle, fauna: trail.fauna,
    anisotropy: Math.min(8, gfx.renderer.capabilities.getMaxAnisotropy()),
  });
  // Topo (paper map) mode: every ground / water / flora / station material learns uTopoMix; later additions are wired by event.
  setTopoStations(stations);
  const topoScene = createTopoScene(scene, { ground, water: terrain.water?.meshes });
  let held = !!opts.hold;
  // Walkable corridor around the trail, wider near the bridge and the stations (teleports and debug cameras are exempt).
  const zones = stations.flatMap((s) => [{ x: s.x, z: s.z, radius: 6 }, { x: s.view.x, z: s.view.z, radius: 6 }]);
  if (terrain.crossing?.deck) zones.push({ x: terrain.crossing.deck.x, z: terrain.crossing.deck.z, radius: 8 });
  const corridor = terrain.trail ? createCorridor({ trail: terrain.trail, zones, ...trail.corridor }) : null;
  const controls = createDesktopControls(camera, gfx.canvas, terrain, flora.colliders, { corridor });
  const view = opts.view ? trail.viewpoints[opts.view - 1] : null;
  const stationN = !view && opts.station && stations[opts.station - 1] ? opts.station - 1 : -1;
  if (stationN >= 0) {
    const p = opts.orbit ? gallery.poseOrbit(stationN, opts.orbit) : gallery.poseFor(stationN);
    controls.setPose(p.position, p.target);
    // Debug aid: screen framing + occlusion of this station's animal from the current camera (see gallery/framing.js).
    window.__spotFraming = () => gallery.framing(camera, scene, stationN);
    window.__setOrbit = (o) => { const q = gallery.poseOrbit(stationN, o); controls.setPose(q.position, q.target); }; // debug aid (orbit shots)
  } else if (view) {
    // Viewpoints flagged `relative` give y as an offset above the ground.
    const rel = view.relative ? 1 : 0;
    const p = view.position, q = view.target;
    controls.setPose(
      { x: p.x, y: p.y + rel * terrain.heightAt(p.x, p.z), z: p.z },
      { x: q.x, y: q.y + rel * terrain.heightAt(q.x, q.z), z: q.z });
  } else {
    const start = terrain.trailCurve.getPointAt(0);
    const ahead = terrain.trailCurve.getPointAt(0.02);
    controls.placeAt(start.x, start.z);
    controls.setPose(camera.position, { x: ahead.x, y: camera.position.y, z: ahead.z });
  }

  // Debug: ?fauna=<modelId> puts one fauna model on a neutral spot and freezes the camera on it (fauna-kit/debug-spot.js).
  const faunaFactory = opts.fauna ? trail.fauna?.[opts.fauna.id] : null;
  const faunaSpot = faunaFactory ? createFaunaDebugSpot({ scene, terrain, factory: faunaFactory, camera, view: opts.fauna }) : null;
  if (faunaSpot) controls.setPose(faunaSpot.pose.position, faunaSpot.pose.target);

  const audio = createAudio({ preset: trail.audio, trailId: trail.id, terrain, stations });
  const touch = isTouchPrimary();
  const touchControls = touch ? createTouchControls(container, controls) : null;
  const groundAt = terrain.groundAt ?? terrain.heightAt;
  // Bench mode: a station-less tour walks the whole trail in `opts.bench` seconds (no stops).
  const benchOn = !!opts.bench && !!terrain.trail;
  const benchSpeed = benchOn ? Math.max(1, terrain.trail.length / (opts.bench * 2.1 * 0.9)) : 1;
  const tour = createTour({ trail: terrain.trail, stations: benchOn ? [] : stations, groundAt, controls, camera, speed: benchOn ? benchSpeed : (opts.tourSpeed || 1) });
  if (!benchOn) controls.on('input', () => tour.pause());
  const bench = benchOn ? createBench({
    renderer: gfx.renderer, duration: opts.bench, root: container,
    getInfo: () => ({ quality: gfx.quality, pixelRatio: gfx.pixelRatio }),
  }) : null;
  if (benchOn) { window.__bench = null; tour.start(); }

  let frames = 0;
  let readyTimer = 0;
  const onFrame = (dt, elapsed) => {
    bench?.update(gfx.frameMs, dt);
    if (terrain.water) terrain.water.update(elapsed);
    flora.update?.(camera.position);
    faunaSpot?.update(dt, elapsed);
    if (!held && !view && stationN < 0 && !faunaSpot) { if (tour.active) tour.update(dt); else controls.update(dt); }
    audio.update(dt, elapsed, camera);
    gallery.update(elapsed, camera.position);
    atmosphere.update(elapsed);
    if (++frames === 2) readyTimer = setTimeout(() => { window.__sceneReady = true; }, 1500);
  };
  gfx.addUpdate(onFrame);
  gfx.setView(scene, camera);
  window.__sceneReady = false;
  window.__stations = stations; // debug aid for screenshots
  window.__debug = { scene, camera, controls, curve: terrain.trailCurve, groundAt, sun: atmosphere }; // debug aid for scripts/test-shadows.mjs
  window.__terrainTriangles =ground.userData.triangles; // debug aid for metrics
  gfx.start();

  return {
    controls,
    atmosphere,
    gallery,
    camera,
    scene,
    canvas: gfx.canvas,
    terrain,
    stations,
    gfx,
    /** Circular trunk colliders `{x, z, radius}` (the dive steers its camera around them). */
    colliders: flora.colliders ?? [],
    audio,
    tour,
    touch,
    touchControls,
    quality: gfx.quality,
    /** Persists the quality level; terrain and vegetation are rebuilt by reloading the page. */
    setQuality(q) {
      gfx.setQuality(q);
      // A forced `?quality=` in the hash would override the new choice after the reload.
      window.location.hash = window.location.hash.replace(/([?&])quality=[^&]*&?/, '$1').replace(/[?&]$/, '');
      window.location.reload();
    },
    /** Topo mode blend: 0 = normal look, 1 = flat paper map. Drives the terrain, water, vegetation dissolve, fog, shafts and sky. */
    setTopoMix(m) {
      topoScene.setMix(m); atmosphere.setTopoMix(m);
      if (backdrop) backdrop.group.visible = m < 0.5; // the painted far wall only makes sense once the camera is low
    },
    getTopoMix() { return topoScene.getMix(); },
    /** Suspends (true) / resumes (false) the walking and tour updates, so a flight can drive the camera. */
    hold(on) { held = on; },
    /** Registers a per-frame callback (dt, elapsed), run after the world's own update. */
    addUpdate(fn) { gfx.addUpdate(fn); },
    removeUpdate(fn) { gfx.removeUpdate(fn); },
    /**
     * First-person start pose on the trail ({position, target}, plain objects reused by the next call).
     * @returns {{position: {x:number,y:number,z:number}, target: {x:number,y:number,z:number}}}
     */
    trailhead() {
      const a = terrain.trailCurve.getPointAt(0), b = terrain.trailCurve.getPointAt(0.02);
      trailheadPose.position.x = a.x; trailheadPose.position.z = a.z;
      trailheadPose.position.y = terrain.heightAt(a.x, a.z) + EYE_HEIGHT;
      trailheadPose.target.x = b.x; trailheadPose.target.y = trailheadPose.position.y; trailheadPose.target.z = b.z;
      return trailheadPose;
    },
    /** Resolves when the shaders are compiled (also for hidden objects) and the station textures are loaded. */
    ready() {
      return Promise.all([
        gfx.renderer.compileAsync(scene, camera),
        new Promise((res) => { const t = () => (window.__galleryReady ? res() : setTimeout(t, 50)); t(); }),
      ]).then(() => {});
    },
    /** Moves the visitor in front of station i (0-based). */
    teleportTo(i) { const p = gallery.poseFor(i); controls.setPose(p.position, p.target); },
    frozen: !!view || stationN >= 0 || benchOn || !!faunaSpot,
    bench,
    dispose() {
      clearTimeout(readyTimer);
      window.__sceneReady = false;
      gfx.stop();
      faunaSpot?.dispose();
      topoScene.dispose();
      topoUniforms.uTopoMix.value = 0;
      controls.dispose();
      audio.dispose();
      touchControls?.dispose();
      atmosphere.dispose();
      disposeSurface?.();
      flora.dispose?.();
      backdrop?.dispose();
      gallery.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      gfx.dispose();
    },
  };
}
