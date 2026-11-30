import * as THREE from 'three';

const _box = new THREE.Box3();
const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ray = new THREE.Raycaster();

/**
 * Debug / acceptance check of an animal station's framing from the current camera: projects the animal's bounding
 * box to the screen and raycasts from the camera to a few points of it.
 * @param {THREE.PerspectiveCamera} camera
 * @param {THREE.Scene} scene
 * @param {THREE.Object3D} object the animal
 * @returns {{heightFraction:number, widthFraction:number, inside:boolean, centre:number[], blocked:number, samples:number, blockers:string[]}}
 *   fractions of the frame height / width covered by the bbox; inside: whole bbox in the middle 70% of the frame
 */
export function measureFraming(camera, scene, object) {
  camera.updateMatrixWorld(true);
  object.updateMatrixWorld(true);
  _box.setFromObject(object, true);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    _v.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).project(camera);
    x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y);
  }
  // Occlusion: ray from the camera to the box centre and to points shrunk toward it; anything solid before the point counts.
  // Targets: ~12 vertices spread over the animal's actual surface (bbox corners may lie in empty space or in the ground).
  const targets = [];
  const verts = [];
  object.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 40))) verts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
  });
  for (let i = 0; i < 12 && verts.length; i++) targets.push(verts[Math.floor((i + 0.5) * verts.length / 12)]);
  const solids = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    for (let p = o; p; p = p.parent) if (p === object) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.transparent || m.depthWrite === false || m.visible === false) return;
    solids.push(o);
  });
  let blocked = 0;
  const blockers = [];
  for (const t of targets) {
    _dir.copy(t).sub(camera.position);
    const dist = _dir.length();
    _ray.set(camera.position, _dir.normalize());
    _ray.near = 0.1; _ray.far = dist;
    const hits = _ray.intersectObjects(solids, false);
    const hit = hits.find((h) => h.distance < dist - 0.03);
    if (hit) { blocked++; blockers.push(`${hit.object.name || hit.object.type}@${hit.distance.toFixed(2)}`); }
  }
  // Height of the lowest sampled vertex above the rendered terrain mesh (negative: buried).
  const terrain = solids.filter((o) => o.name === 'terrain');
  let minGap = Infinity;
  for (const v of verts) {
    _ray.set(_v.set(v.x, v.y + 3, v.z), _dir.set(0, -1, 0));
    _ray.near = 0; _ray.far = 10;
    const hit = _ray.intersectObjects(terrain, false)[0];
    if (hit) minGap = Math.min(minGap, v.y - hit.point.y);
  }
  return {
    minGroundGap: +minGap.toFixed(3),
    heightFraction: +((y1 - y0) / 2).toFixed(3), widthFraction: +((x1 - x0) / 2).toFixed(3),
    inside: x0 >= -0.7 && x1 <= 0.7 && y0 >= -0.7 && y1 <= 0.7,
    centre: [+((x0 + x1) / 2).toFixed(2), +((y0 + y1) / 2).toFixed(2)],
    blocked, samples: targets.length, blockers,
  };
}
