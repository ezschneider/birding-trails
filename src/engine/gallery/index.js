import * as THREE from 'three';
import { buildStationMesh, beamTime } from './station-mesh.js';
import { buildAnimalStation } from './spot-mesh.js';
import { CAM_DIST } from './placement.js';
import { measureFraming } from './framing.js';
import { mulberry32 } from '../util/rng.js';
import { loadSeen, saveSeen } from './progress.js';

export { loadBirds } from './birds.js';
export { planStations } from './placement.js';
export { loadSeen } from './progress.js';

const EYE = 1.65;

/**
 * Photo stations in the scene: animal viewing spots (fauna model + perch + marker, see spot-mesh.js) or, for entries
 * without a model, frames + light beams (built when each thumbnail has loaded, with the photo's natural aspect
 * ratio), proximity detection, seen-state persistence and teleport poses.
 * Per-frame `update` is allocation-free.
 * @param {{
 *  scene: THREE.Scene, stations: import('./placement.js').Station[], trailId: string,
 *  groundAt: (x:number, z:number) => number, surfaceAt?: (x:number, z:number) => number (rendered ground, slower), style?: object|string, anisotropy?: number,
 *  fauna?: Record<string, (rng: () => number) => object>
 * }} opts fauna: the trail contract's `fauna` (model id -> factory)
 */
export function createGallery({ scene, stations, trailId, groundAt, surfaceAt, style, anisotropy = 4, fauna }) {
  const seen = loadSeen(trailId);
  const meshes = new Array(stations.length).fill(null);
  const listeners = { near: [], seen: [] };
  const loader = new THREE.TextureLoader();
  const textures = [];
  let disposed = false;
  const animals = new Array(stations.length).fill(null);
  let pending = 0;
  let lastT = -1;
  let near = null, hint = null;
  const pose = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };

  const isSeen = (i) => seen.has(stations[i].bird.id);

  // Animal stations are built synchronously; board stations wait for their thumbnail.
  stations.forEach((st, i) => {
    if (st.kind !== 'animal') pending++;
  });
  window.__galleryReady = pending === 0;

  stations.forEach((st, i) => {
    if (st.kind === 'animal') {
      try {
        const animal = fauna[st.bird.model](mulberry32(hashId(st.bird.id)));
        const a = buildAnimalStation(st, animal, groundAt, surfaceAt ?? groundAt);
        a.setSeen(isSeen(i));
        scene.add(a.root);
        animals[i] = a;
        (window.__animalObjects ??= [])[i] = animal.object; // debug aid for screenshots
      } catch (err) {
        console.error('fauna', st.bird.model, err);
      }
      return;
    }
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
      animals[i]?.setSeen(true);
      emit('seen', i);
    },
    /** Camera pose in front of station i, facing it (plain objects reused between calls). */
    poseFor(i) {
      const st = stations[i];
      let vx = st.view.x, vz = st.view.z;
      if (st.kind === 'animal') {
        // Close enough that the animal fills a readable part of the frame (the visitor can walk closer still).
        const dx = vx - st.x, dz = vz - st.z, l = Math.hypot(dx, dz) || 1;
        const d = st.animal.perch === 'ground' ? CAM_DIST.ground : st.animal.perch === 'water' ? CAM_DIST.water : CAM_DIST.perched;
        vx = st.x + (dx / l) * d; vz = st.z + (dz / l) * d;
      }
      pose.position.x = vx; pose.position.z = vz;
      pose.position.y = groundAt(vx, vz) + EYE;
      pose.target.x = st.x; pose.target.y = st.centerY; pose.target.z = st.z;
      return pose;
    },
    /** Debug: framing / occlusion report of station i's animal from `camera` (null when it has none). */
    framing(camera, scn, i) {
      const o = animals[i]?.object;
      return o ? measureFraming(camera, scn, o) : null;
    },
    /** Debug: camera on a circle around the station's look-at point ({deg, dist, elev}: azimuth, metres, elevation degrees). */
    poseOrbit(i, { deg, dist, elev }) {
      const st = stations[i];
      const a = (deg * Math.PI) / 180, e = (elev * Math.PI) / 180;
      const base = Math.atan2(st.facing.x, st.facing.z);
      pose.position.x = st.x + Math.sin(base + a) * Math.cos(e) * dist;
      pose.position.z = st.z + Math.cos(base + a) * Math.cos(e) * dist;
      pose.position.y = Math.max(groundAt(pose.position.x, pose.position.z) + 0.25, st.centerY + Math.sin(e) * dist);
      pose.target.x = st.x; pose.target.y = st.centerY; pose.target.z = st.z;
      return pose;
    },
    /** @param {number} dt @param {number} elapsed @param {{x:number,y:number,z:number}} cam */
    update(elapsed, cam) {
      beamTime.value = elapsed;
      const dt = lastT < 0 ? 0 : Math.min(0.1, Math.max(0, elapsed - lastT));
      lastT = elapsed;
      for (let i = 0; i < animals.length; i++) animals[i]?.update(dt, elapsed, cam);
      let best = null, bestR = 1, hintSt = null, hintR = 99;
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i];
        const dx = cam.x - st.spot.x, dz = cam.z - st.spot.z;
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
      for (const a of animals) { if (a) { scene.remove(a.root); a.dispose(); } }
      for (const t of textures) t.dispose();
      listeners.near.length = listeners.seen.length = 0;
    },
  };
}

function hashId(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
