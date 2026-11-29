import { buildTerrain } from './terrain.js';

const terrain = buildTerrain();
const EYE = 1.65;

/** Six fixed views along the trail: [{ position, target }]. */
export default [0.04, 0.2, 0.38, 0.55, 0.72, 0.9].map((u) => {
  const p = terrain.trailCurve.getPointAt(u);
  const q = terrain.trailCurve.getPointAt(Math.min(1, u + 0.03));
  return {
    position: { x: p.x, y: terrain.heightAt(p.x, p.z) + EYE, z: p.z },
    target: { x: q.x, y: terrain.heightAt(q.x, q.z) + EYE, z: q.z },
  };
});
