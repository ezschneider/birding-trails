import * as THREE from 'three';
import { mulberry32 } from '../util/rng.js';

/**
 * Debug / screenshot spot for one fauna model: the animal on a neutral spot on the trail (a bare branch on a stake for
 * `perch: 'branch'`), plus a camera pose orbiting it. Used by the `?fauna=<modelId>` route.
 * @param {object} o
 * @param {THREE.Scene} o.scene
 * @param {{trailCurve: THREE.Curve<THREE.Vector3>, groundAt?: Function, heightAt: Function}} o.terrain
 * @param {(rng: () => number) => import('./index.js').Animal} o.factory
 * @param {THREE.Camera} o.camera
 * @param {{seed?: number, angle?: number, elevation?: number, dist?: number, at?: number, shift?: number[]}} [o.view] angle: degrees around the
 *   animal (0 = in front, 90 = its left side as seen from +X); elevation: degrees above the horizon; dist: framing multiplier;
 *   at: trail parameter 0..1 of the spot; shift: [x, y, z] metres added to the look-at point
 * @returns {{animal: import('./index.js').Animal, pose: {position: {x:number,y:number,z:number}, target: {x:number,y:number,z:number}},
 *   update: (dt: number, elapsed: number) => void, dispose: () => void}}
 */
export function createFaunaDebugSpot({ scene, terrain, factory, camera, view = {} }) {
  const rng = mulberry32(view.seed ?? 1);
  const animal = factory(rng);
  const ground = terrain.groundAt ?? terrain.heightAt;
  const p = terrain.trailCurve.getPointAt(view.at ?? 0.045);
  const gy = ground(p.x, p.z);
  const group = new THREE.Group();
  const scale = animal.displayScale ?? 1;
  const owned = [];
  let baseY = gy;
  if (animal.perch === 'branch') {
    baseY = gy + 1.25;
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 });
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.9, 8), mat);
    branch.rotation.z = Math.PI / 2;
    branch.position.set(0, -0.011, 0);
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 1.25, 8), mat);
    stake.position.set(0.35, -0.625, 0);
    group.add(branch, stake);
    owned.push(branch.geometry, stake.geometry, mat);
  }
  group.position.set(p.x, baseY, p.z);
  animal.object.scale.setScalar(scale);
  group.add(animal.object);
  scene.add(group);

  const size = Math.max(animal.height, animal.length * 0.55) * scale;
  const d = Math.max(0.3, size * 1.15) * (view.dist ?? 1);
  const a = ((view.angle ?? 0) * Math.PI) / 180, e = ((view.elevation ?? 12) * Math.PI) / 180;
  const sh = view.shift ?? [];
  const target = { x: p.x + (sh[0] || 0), y: baseY + animal.height * scale * 0.5 + (sh[1] || 0), z: p.z + (sh[2] || 0) };
  const pose = {
    position: { x: target.x + Math.sin(a) * Math.cos(e) * d, y: target.y + Math.sin(e) * d, z: target.z + Math.cos(a) * Math.cos(e) * d },
    target,
  };
  return {
    animal, pose,
    update(dt, elapsed) { animal.update(dt, elapsed, camera.position); },
    dispose() { scene.remove(group); animal.dispose(); for (const o of owned) o.dispose(); },
  };
}
