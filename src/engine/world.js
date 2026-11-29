import * as THREE from 'three';
import { createRenderer } from './renderer.js';
import { buildTerrainMesh } from './terrain/heightfield.js';
import { createSky } from './atmosphere/sky.js';
import { createDesktopControls } from './controls/desktop.js';

/**
 * Builds a playable world from a trail definition (contract in PROMPT.md section 3).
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
  const ground = buildTerrainMesh(terrain.heightAt, terrain.bounds);
  scene.add(ground);
  const flora = trail.buildFlora({}, terrain) || [];
  for (const o of flora) scene.add(o);
  const sky = createSky(scene, trail.atmosphere);

  const controls = createDesktopControls(camera, gfx.canvas, terrain);
  const view = opts.view ? trail.viewpoints[opts.view - 1] : null;
  if (view) {
    controls.setPose(view.position, view.target);
  } else {
    const start = terrain.trailCurve.getPointAt(0);
    const ahead = terrain.trailCurve.getPointAt(0.02);
    controls.placeAt(start.x, start.z);
    controls.setPose(camera.position, { x: ahead.x, y: camera.position.y, z: ahead.z });
  }

  let frames = 0;
  let readyTimer = 0;
  const onFrame = (dt) => {
    if (!view) controls.update(dt);
    sky.update(camera);
    if (++frames === 2) readyTimer = setTimeout(() => { window.__sceneReady = true; }, 1500);
  };
  gfx.addUpdate(onFrame);
  gfx.setView(scene, camera);
  window.__sceneReady = false;
  gfx.start();

  return {
    controls,
    frozen: !!view,
    dispose() {
      clearTimeout(readyTimer);
      window.__sceneReady = false;
      gfx.stop();
      controls.dispose();
      sky.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      gfx.dispose();
    },
  };
}
