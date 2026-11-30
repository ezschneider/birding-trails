import { computeTopoFraming, projectToTopo } from './framing.js';

/**
 * Map layout of a world: the overhead framing that contains the whole trail and every photo station, plus the trail
 * polyline and station dots projected to the pixels of a W x H image rendered with that framing. Used by `scripts/topo.mjs`
 * (through `window.__topo` on `#/<id>?topo=1`) and as the fallback framing of the dive when a trail has no `topo-path.json`.
 * Build-time / one-off: allocates freely.
 *
 * @param {{terrain: object, stations: {x:number,z:number}[]}} world
 * @param {{aspect?: number, width?: number, height?: number, fov?: number, margin?: number, step?: number, contourStep?: number}} [o]
 *   contourStep: metres between contour lines (default 4); width/height: image size in px (default 2400 x 1500); step: path point spacing in metres (default 2)
 * @returns {{framing: import('./framing.js').TopoFraming, viewBox: string, path: string, stations: {x:number,y:number}[],
 *   metresPerPixel: number}}
 */
export function buildTopoLayout(world, o = {}) {
  const { terrain, stations = [] } = world;
  const aspect = o.aspect ?? 1.6;
  const W = o.width ?? 2400, H = o.height ?? Math.round(W / aspect);
  const poly = terrain.trail?.polyline;
  if (!poly) throw new Error('buildTopoLayout: the terrain has no trail polyline');
  const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  let sumY = 0;
  const grow = (x, z) => { box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x); box.minZ = Math.min(box.minZ, z); box.maxZ = Math.max(box.maxZ, z); };
  for (let i = 0; i < poly.count; i++) { grow(poly.x[i], poly.z[i]); sumY += poly.y[i]; }
  for (const s of stations) grow(s.x, s.z);
  const framing = computeTopoFraming(box, { aspect, groundY: sumY / poly.count, fov: o.fov, margin: o.margin });
  framing.imageWidth = W; framing.imageHeight = H; framing.contourStep = o.contourStep ?? 4;

  const p = { x: 0, y: 0 };
  const every = Math.max(1, Math.round((o.step ?? 2) / (poly.length / Math.max(1, poly.count - 1))));
  const parts = [];
  for (let i = 0; i < poly.count; i += every) {
    projectToTopo(framing, poly.x[i], poly.y[i], poly.z[i], W, H, p);
    parts.push(`${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  const last = poly.count - 1;
  if (last % every) { projectToTopo(framing, poly.x[last], poly.y[last], poly.z[last], W, H, p); parts.push(`L${p.x.toFixed(1)} ${p.y.toFixed(1)}`); }
  const dots = stations.map((s) => {
    const q = projectToTopo(framing, s.x, terrain.heightAt(s.x, s.z), s.z, W, H, { x: 0, y: 0 });
    return { x: +q.x.toFixed(1), y: +q.y.toFixed(1) };
  });
  return { framing, viewBox: `0 0 ${W} ${H}`, path: parts.join(''), stations: dots, metresPerPixel: framing.width / W };
}
