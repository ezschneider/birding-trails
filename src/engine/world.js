import * as THREE from 'three';
import { createRenderer } from './renderer.js';
import { buildTerrainMesh, terrainFocus } from './terrain/heightfield.js';
import { createAtmosphere } from './atmosphere/index.js';
import { applyGroundSurface } from './shaders/terrain-surface.js';
import { createDesktopControls } from './controls/desktop.js';
import { planStations, createGallery } from './gallery/index.js';
import { createBackdrop } from './flora-kit/backdrop.js';
import { createAudio } from './audio/index.js';
import { createCorridor } from './controls/corridor.js';
import { createTour } from './controls/tour.js';
import { createTouchControls, isTouchPrimary } from './controls/touch.js';

/**
 * Builds a playable world from a trail definition (contract in PROMPT.md section 3).
 * `trail.buildTerrain()` returns { heightAt, trailCurve, water, bounds, meshes[], colorAt? }: extra meshes are added
 * to the scene, `water.update(elapsed)` runs each frame and `heightAt` drives collision.
 * @param {object} trail trail definition
 * @param {HTMLElement} container
 * @param {{view?: number|null, station?: number|null, birds?: object[], tourSpeed?: number}} [opts] tourSpeed: debug time acceleration of the guided tour; view: 1-based viewpoint index to freeze
 *   the camera at; station: 1-based station to stand in front of (frozen); birds: the trail's birds.json entries
 * @returns {{controls: ReturnType<typeof createDesktopControls>, frozen: boolean, dispose: () => void}}
 */
export function createWorld(trail, container, opts = {}) {
  const gfx = createRenderer(container);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
  scene.add(camera);

  const terrain = trail.buildTerrain({});
  const ground = buildTerrainMesh(terrain.groundAt ?? terrain.heightAt, terrain.bounds, { quality: gfx.quality, colorAt: terrain.colorAt, focus: terrainFocus(terrain) });
  scene.add(ground);
  for (const m of terrain.meshes || []) scene.add(m);
  // Stations are planned first so the flora can keep clear of them.
  const stations = opts.birds?.length ? planStations({ terrain, birds: opts.birds, atmosphere: trail.atmosphere }) : [];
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
  const atmosphere = createAtmosphere({ scene, camera, renderer: gfx.renderer, quality: gfx.quality, preset: trail.atmosphere, terrain });

  const gallery = createGallery({
    scene, stations, trailId: trail.id, groundAt: terrain.groundAt ?? terrain.heightAt, style: trail.stationStyle,
    anisotropy: Math.min(8, gfx.renderer.capabilities.getMaxAnisotropy()),
  });
  // Walkable corridor around the trail, wider near the bridge and the stations (teleports and debug cameras are exempt).
  const zones = stations.flatMap((s) => [{ x: s.x, z: s.z, radius: 6 }, { x: s.view.x, z: s.view.z, radius: 6 }]);
  if (terrain.crossing?.deck) zones.push({ x: terrain.crossing.deck.x, z: terrain.crossing.deck.z, radius: 8 });
  const corridor = terrain.trail ? createCorridor({ trail: terrain.trail, zones, ...trail.corridor }) : null;
  const controls = createDesktopControls(camera, gfx.canvas, terrain, flora.colliders, { corridor });
  const view = opts.view ? trail.viewpoints[opts.view - 1] : null;
  const stationN = !view && opts.station && stations[opts.station - 1] ? opts.station - 1 : -1;
  if (stationN >= 0) {
    const p = gallery.poseFor(stationN);
    controls.setPose(p.position, p.target);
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

  const audio = createAudio({ preset: trail.audio, trailId: trail.id, terrain, stations });
  const touch = isTouchPrimary();
  const touchControls = touch ? createTouchControls(container, controls) : null;
  const groundAt = terrain.groundAt ?? terrain.heightAt;
  const tour = createTour({ trail: terrain.trail, stations, groundAt, controls, camera, speed: opts.tourSpeed || 1 });
  controls.on('input', () => tour.pause());

  let frames = 0;
  let readyTimer = 0;
  const onFrame = (dt, elapsed) => {
    if (terrain.water) terrain.water.update(elapsed);
    flora.update?.(camera.position);
    if (!view && stationN < 0) { if (tour.active) tour.update(dt); else controls.update(dt); }
    audio.update(dt, elapsed, camera);
    gallery.update(elapsed, camera.position);
    atmosphere.update(elapsed);
    if (++frames === 2) readyTimer = setTimeout(() => { window.__sceneReady = true; }, 1500);
  };
  gfx.addUpdate(onFrame);
  gfx.setView(scene, camera);
  window.__sceneReady = false;
  window.__stations = stations; // debug aid for screenshots
  window.__terrainTriangles = ground.userData.triangles; // debug aid for metrics
  gfx.start();

  return {
    controls,
    atmosphere,
    gallery,
    audio,
    tour,
    touch,
    touchControls,
    quality: gfx.quality,
    /** Persists the quality level; terrain and vegetation are rebuilt by reloading the page. */
    setQuality(q) { gfx.setQuality(q); window.location.reload(); },
    /** Moves the visitor in front of station i (0-based). */
    teleportTo(i) { const p = gallery.poseFor(i); controls.setPose(p.position, p.target); },
    frozen: !!view || stationN >= 0,
    dispose() {
      clearTimeout(readyTimer);
      window.__sceneReady = false;
      gfx.stop();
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
