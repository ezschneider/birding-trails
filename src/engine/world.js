import * as THREE from 'three';
import { createRenderer } from './renderer.js';
import { buildTerrainMesh } from './terrain/heightfield.js';
import { createAtmosphere } from './atmosphere/index.js';
import { applyGroundSurface } from './shaders/terrain-surface.js';
import { createDesktopControls } from './controls/desktop.js';

/**
 * Builds a playable world from a trail definition (contract in PROMPT.md section 3).
 * `trail.buildTerrain()` returns { heightAt, trailCurve, water, bounds, meshes[], colorAt? }: extra meshes are added
 * to the scene, `water.update(elapsed)` runs each frame and `heightAt` drives collision.
 * @param {object} trail trail definition
 * @param {HTMLElement} container
 * @param {{view?: number|null}} [opts] view: 1-based viewpoint index to freeze the camera at
 * @returns {{controls: ReturnType<typeof createDesktopControls>, frozen: boolean, dispose: () => void}}
 */
export function createWorld(trail, container, opts = {}) {
  const gfx = createRenderer(container);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
  scene.add(camera);

  const terrain = trail.buildTerrain({});
  const ground = buildTerrainMesh(terrain.groundAt ?? terrain.heightAt, terrain.bounds, { quality: gfx.quality, colorAt: terrain.colorAt });
  scene.add(ground);
  for (const m of terrain.meshes || []) scene.add(m);
  const flora = trail.buildFlora({ quality: gfx.quality }, terrain) || [];
  for (const o of flora) scene.add(o);
  const disposeSurface = terrain.surface ? applyGroundSurface(ground, terrain.surface, { mapSize: gfx.quality === 'low' ? 512 : 1024 }) : null;
  ground.receiveShadow = true;
  for (const m of terrain.meshes || []) {
    if (m.material && !m.material.isShaderMaterial) { m.castShadow = true; m.receiveShadow = true; }
  }
  const atmosphere = createAtmosphere({ scene, camera, renderer: gfx.renderer, quality: gfx.quality, preset: trail.atmosphere, terrain });

  const controls = createDesktopControls(camera, gfx.canvas, terrain, flora.colliders);
  const view = opts.view ? trail.viewpoints[opts.view - 1] : null;
  if (view) {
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

  let frames = 0;
  let readyTimer = 0;
  const onFrame = (dt, elapsed) => {
    if (terrain.water) terrain.water.update(elapsed);
    flora.update?.(camera.position);
    if (!view) controls.update(dt);
    atmosphere.update(elapsed);
    if (++frames === 2) readyTimer = setTimeout(() => { window.__sceneReady = true; }, 1500);
  };
  gfx.addUpdate(onFrame);
  gfx.setView(scene, camera);
  window.__sceneReady = false;
  gfx.start();

  return {
    controls,
    atmosphere,
    frozen: !!view,
    dispose() {
      clearTimeout(readyTimer);
      window.__sceneReady = false;
      gfx.stop();
      controls.dispose();
      atmosphere.dispose();
      disposeSurface?.();
      flora.dispose?.();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      gfx.dispose();
    },
  };
}
