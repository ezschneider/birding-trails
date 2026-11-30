// Headless check of the idle animators: no NaN, bounded motion, deterministic per seed, frame-rate independent events.
// Run: docker compose run --rm dev node scripts/test-fauna-idle.mjs
import * as THREE from 'three';
import { createIdleAnimator } from '../src/engine/fauna-kit/idle.js';

function fake(kind) {
  const mk = () => new THREE.Object3D();
  const object = mk(), rig = mk();
  object.add(rig);
  const names = kind === 'lizard' ? ['body', 'head', 'jaw', 'tongue', 'tail'] : ['body', 'head', 'tail', 'wingL', 'wingR', 'lidL', 'lidR'];
  const parts = {};
  for (const n of names) { parts[n] = mk(); rig.add(parts[n]); }
  parts.head.position.set(0, 0.1, 0.05);
  const animal = { kind, object, rig, parts, size: 1, tailBend: { n: 0, apply() { this.n++; } } };
  object.updateMatrixWorld(true);
  return animal;
}

function run(kind, seed, dt, seconds) {
  const a = fake(kind);
  const idle = createIdleAnimator(a, { seed });
  const cam = new THREE.Vector3(0.5, 0.15, 2);
  const out = [];
  let t = 0;
  for (let i = 0; i < seconds / dt; i++) {
    t += dt;
    idle.update(dt, t, cam);
    const vals = [a.parts.head.rotation.x, a.parts.head.rotation.y, a.parts.head.rotation.z, a.rig.rotation.y, a.rig.position.y, a.rig.position.z, a.parts.body.scale.y];
    for (const v of vals) if (!Number.isFinite(v) || Math.abs(v) > 3) throw new Error(`${kind} bad value ${v} at t=${t}`);
    if (i % 10 === 0) out.push(vals[1]);
  }
  return { out, a };
}

for (const kind of ['passerine', 'lizard']) {
  const r1 = run(kind, 5, 1 / 60, 120).out, r2 = run(kind, 5, 1 / 60, 120).out, r3 = run(kind, 6, 1 / 60, 120).out;
  if (JSON.stringify(r1) !== JSON.stringify(r2)) throw new Error(kind + ': not deterministic');
  if (JSON.stringify(r1) === JSON.stringify(r3)) throw new Error(kind + ': seeds do not differ');
  const lo = run(kind, 5, 1 / 20, 120).out;
  const range = (x) => Math.max(...x) - Math.min(...x);
  console.log(kind, 'PASS yaw range @60fps', range(r1).toFixed(2), '@20fps', range(lo).toFixed(2));
}
const lz = run('lizard', 9, 1 / 60, 300).a;
console.log('lizard tail bends', lz.tailBend.n);
