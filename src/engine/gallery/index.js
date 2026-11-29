import * as THREE from 'three';
import { buildStationMesh, beamTime } from './station-mesh.js';
import { loadSeen, saveSeen } from './progress.js';

export { loadBirds } from './birds.js';
export { planStations } from './placement.js';
export { loadSeen } from './progress.js';

const EYE = 1.65;

/**
 * Photo stations in the scene: frames + light beams (built when each thumbnail has loaded, with the photo's
 * natural aspect ratio), proximity detection, seen-state persistence and teleport poses.
 * Per-frame `update` is allocation-free.
 * @param {{
 *  scene: THREE.Scene, stations: import('./placement.js').Station[], trailId: string,
 *  groundAt: (x:number, z:number) => number, style?: object|string, anisotropy?: number
 * }} opts
 */
export function createGallery({ scene, stations, trailId, groundAt, style, anisotropy = 4 }) {
  const seen = loadSeen(trailId);
  const meshes = new Array(stations.length).fill(null);
  const listeners = { near: [], seen: [] };
  const loader = new THREE.TextureLoader();
  const textures = [];
  let disposed = false;
  let pending = stations.length;
  let near = null, hint = null;
  const pose = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };

  const isSeen = (i) => seen.has(stations[i].bird.id);
  window.__galleryReady = stations.length === 0;

  stations.forEach((st, i) => {
    loader.load(st.bird.thumbUrl, (tex) => {
      if (disposed) { tex.dispose(); return; }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;
      textures.push(tex);
      const img = tex.image;
      const aspect = (img.naturalWidth || img.width) / (img.naturalHeight || img.height) || 1.5;
      const m = buildStationMesh(st, tex, aspect, style);
      m.setSeen(isSeen(i));
      scene.add(m.root);
      meshes[i] = m;
      if (--pending === 0) window.__galleryReady = true;
    }, undefined, () => { if (--pending === 0) window.__galleryReady = true; });
  });

  function emit(ev, a, b) { const l = listeners[ev]; for (let i = 0; i < l.length; i++) l[i](a, b); }

  return {
    stations,
    /** @param {'near'|'seen'} ev near: (station|null, hintStation|null); seen: (index) */
    on(ev, fn) { listeners[ev].push(fn); },
    isSeen,
    get seenCount() { let c = 0; for (let i = 0; i < stations.length; i++) if (isSeen(i)) c++; return c; },
    /** Marks a station's bird as seen and persists it. */
    markSeen(i) {
      const id = stations[i].bird.id;
      if (seen.has(id)) return;
      seen.add(id);
      saveSeen(trailId, seen);
      meshes[i]?.setSeen(true);
      emit('seen', i);
    },
    /** Camera pose in front of station i, facing it (plain objects reused between calls). */
    poseFor(i) {
      const st = stations[i];
      pose.position.x = st.view.x; pose.position.z = st.view.z;
      pose.position.y = groundAt(st.view.x, st.view.z) + EYE;
      pose.target.x = st.x; pose.target.y = st.centerY; pose.target.z = st.z;
      return pose;
    },
    /** @param {number} dt @param {number} elapsed @param {{x:number,y:number,z:number}} cam */
    update(elapsed, cam) {
      beamTime.value = elapsed;
      let best = null, bestR = 1, hintSt = null, hintR = 99;
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i];
        const dx = cam.x - st.x, dz = cam.z - st.z;
        const r = Math.sqrt(dx * dx + dz * dz) / st.interact;
        if (r < bestR) { bestR = r; best = st; }
        // Canopy / sky birds: a look-up hint a little before the prompt radius.
        if (st.kind === 'floating' && r < 2.2 && r >= 1 && r < hintR && !isSeen(i)) { hintR = r; hintSt = st; }
      }
      if (best !== near || hintSt !== hint) {
        near = best; hint = hintSt;
        emit('near', near, hint);
      }
    },
    dispose() {
      disposed = true;
      for (const m of meshes) { if (m) { scene.remove(m.root); m.dispose(); } }
      for (const t of textures) t.dispose();
      listeners.near.length = listeners.seen.length = 0;
    },
  };
}
