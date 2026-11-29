import * as THREE from 'three';
import { MAX_SPOTS } from '../shaders/shared.js';

/**
 * Resolves preset clearings into world positions on the ground.
 * A spot is either absolute `{ x, z, radius }` or relative to the trail `{ trailT, along?, side?, radius }`
 * (trailT 0..1 along the trail, `along` metres further along it, `side` metres to the right of travel).
 * @param {object[]} spots preset spots
 * @param {{heightAt:(x:number,z:number)=>number, trailCurve?: THREE.Curve<THREE.Vector3>}} terrain
 * @returns {{x:number, z:number, y:number, radius:number}[]}
 */
export function resolveSpots(spots, terrain) {
  const out = [];
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  for (const s of (spots ?? []).slice(0, MAX_SPOTS)) {
    let x = s.x, z = s.z;
    if (s.trailT !== undefined && terrain.trailCurve) {
      const u = Math.min(1, Math.max(0, s.trailT));
      terrain.trailCurve.getPointAt(u, p);
      terrain.trailCurve.getTangentAt(u, t);
      const side = s.side ?? 0, along = s.along ?? 0;
      x = p.x + t.x * along - t.z * side;
      z = p.z + t.z * along + t.x * side;
    }
    out.push({ x, z, y: terrain.heightAt(x, z), radius: s.radius ?? 6 });
  }
  return out;
}
