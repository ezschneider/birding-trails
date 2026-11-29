import * as THREE from 'three';
import { makeNoise2D, fbm } from '../../engine/util/noise.js';

const BOUNDS = { minX: -220, maxX: 220, minZ: -220, maxZ: 220 };

/**
 * Gently rolling ground plus a ~400 m trail spline (placeholder shape).
 * @returns {{heightAt:(x:number,z:number)=>number, trailCurve:THREE.CatmullRomCurve3, water:null, bounds:object}}
 */
export function buildTerrain() {
  const noise = makeNoise2D(1337);
  const heightAt = (x, z) => 4 * fbm(noise, x * 0.012, z * 0.012, 4) + 1.2 * noise(x * 0.05, z * 0.05);
  const pts = [
    [-150, -120], [-90, -90], [-40, -110], [10, -70], [40, -20], [10, 30],
    [-40, 60], [-20, 110], [40, 120], [100, 90], [140, 40],
  ].map(([x, z]) => new THREE.Vector3(x, heightAt(x, z), z));
  const trailCurve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  return { heightAt, trailCurve, water: null, bounds: BOUNDS };
}
