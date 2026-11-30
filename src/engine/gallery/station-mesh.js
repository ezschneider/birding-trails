import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Shared time uniform for every beam. */
export const beamTime = { value: 0 };

const WOOD = { frame: 0x4a3322, post: 0x5b4330, bark: 0x4a3d30, dark: 0x2c2118, backing: 0x2a2018 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);

export function paint(g, color) {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}

export function box(w, h, d, x, y, z, color, rx = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  _q.setFromEuler(_e.set(rx, 0, rz));
  g.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _s));
  return paint(g, color);
}

export function cylinder(r0, r1, h, x, y, z, color, seg = 10, rz = 0) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1);
  _q.setFromEuler(_e.set(0, 0, rz));
  g.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _s));
  return paint(g, color);
}

let glowTexture = null;
export function getGlowTexture() {
  if (glowTexture) return glowTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,236,170,1)');
  g.addColorStop(0.45, 'rgba(255,214,130,0.35)');
  g.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  glowTexture = new THREE.CanvasTexture(c);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

const BEAM_VERT = /* glsl */`
varying vec3 vN; varying vec3 vV; varying float vY; varying float vDist;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vY = uv.y;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const BEAM_FRAG = /* glsl */`
uniform float uTime; uniform float uIntensity; uniform float uPulse; uniform float uPhase; uniform vec3 uColor; uniform float uH;
varying vec3 vN; varying vec3 vV; varying float vY; varying float vDist;
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.6);
  float a = smoothstep(0.0, 1.5 / uH, vY) * smoothstep(0.0, 0.5 / uH, 1.0 - vY) * (1.0 - smoothstep(0.55, 1.0, vY));
  a *= edge * uIntensity * (1.0 - uPulse * 0.3 + uPulse * 0.3 * sin(uTime * 2.0 + uPhase));
  a *= 1.0 - smoothstep(70.0, 140.0, vDist);
  a *= smoothstep(0.6, 2.5, vDist);
  gl_FragColor = vec4(uColor, a);
}`;

/**
 * Resolves the look: `style` may be 'rustic' | 'floating' | undefined, or
 * `{ style, byHabitat: {habitat: style}, wood }`.
 * @returns {{kind: 'post'|'trunk'|'floating', wood: number}}
 */
function resolveStyle(station, style) {
  const o = typeof style === 'string' ? { style } : style ?? {};
  const forced = o.byHabitat?.[station.habitat] ?? o.style;
  let kind = station.kind;
  if (forced === 'floating') kind = 'floating';
  else if (forced === 'rustic' && kind === 'floating') kind = 'post';
  return { kind, wood: o.wood ?? WOOD.frame };
}

/**
 * Builds the visible parts of one station for a photo of aspect `aspect` (width / height).
 * Returns the root group (local +Z = the way the photo faces) and handles for animation / disposal.
 * @param {import('./placement.js').Station} st
 * @param {THREE.Texture} texture thumbnail
 * @param {number} aspect natural width / height of the photo
 * @param {object|string} [style] trail style override
 */
export function buildStationMesh(st, texture, aspect, style) {
  const { kind, wood } = resolveStyle(st, style);
  const W = st.width, H = W / aspect;
  const f = kind === 'floating' ? 0.04 : 0.07;
  const rise = st.centerY - st.groundY;
  const root = new THREE.Group();
  root.position.set(st.x, st.groundY, st.z);
  root.rotation.y = Math.atan2(st.facing.x, st.facing.z);

  const panel = new THREE.Group();
  panel.position.set(0, rise, 0);
  root.add(panel);

  const parts = [];
  // Frame boards and backing.
  const fc = kind === 'floating' ? WOOD.dark : wood;
  parts.push(box(W + 2 * f, f, 0.1, 0, H / 2 + f / 2, 0, fc), box(W + 2 * f, f, 0.1, 0, -H / 2 - f / 2, 0, fc));
  parts.push(box(f, H, 0.1, -W / 2 - f / 2, 0, 0, fc), box(f, H, 0.1, W / 2 + f / 2, 0, 0, fc));
  parts.push(box(W, H, 0.03, 0, 0, -0.03, WOOD.backing));
  const panelGeo = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());

  const stand = [];
  if (kind === 'post') {
    const px = W / 2 + f + 0.06, top = rise + H / 2 + f + 0.3;
    stand.push(cylinder(0.075, 0.065, top + 0.25, -px, (top - 0.25) / 2, -0.07, WOOD.post, 8));
    stand.push(cylinder(0.075, 0.065, top + 0.25, px, (top - 0.25) / 2, -0.07, WOOD.post, 8));
    stand.push(box(W + 0.5, 0.09, 0.5, 0, top + 0.02, 0.02, WOOD.post, -0.2, 0));
    stand.push(box(W + 0.7, 0.04, 0.62, 0, top + 0.1, 0.06, WOOD.dark, -0.2, 0));
  } else if (kind === 'trunk') {
    const th = rise + H / 2 + 1.6;
    stand.push(cylinder(0.42, 0.24, th, 0, th / 2 - 0.1, -0.4, WOOD.bark, 12));
    stand.push(cylinder(0.05, 0.03, 0.7, 0.3, th * 0.8, -0.5, WOOD.bark, 6, -1.1));
    stand.push(cylinder(0.05, 0.03, 0.6, -0.28, th * 0.62, -0.5, WOOD.bark, 6, 1.2));
    stand.push(box(W * 0.35, 0.06, 0.1, 0, H / 2 + f + 0.04, -0.05, WOOD.dark));
    stand.push(box(W + 2 * f + 0.1, 0.05, 0.3, 0, H / 2 + f + 0.1, 0.05, WOOD.dark, -0.25, 0));
  }
  const standGeo = stand.length ? mergeGeometries(stand) : null;
  stand.forEach((g) => g.dispose());

  const woodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  const frameMesh = new THREE.Mesh(panelGeo, woodMat);
  frameMesh.castShadow = true;
  panel.add(frameMesh);
  let standMesh = null;
  if (standGeo) { standMesh = new THREE.Mesh(standGeo, woodMat); standMesh.castShadow = true; root.add(standMesh); }

  // The photo itself: thumbnail, true aspect ratio, unlit so it stays readable under the canopy.
  const photoMat = new THREE.MeshBasicMaterial({ map: texture, color: 0xf0f0f0, fog: false, toneMapped: false });
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(W, H), photoMat);
  photo.position.z = 0.02;
  panel.add(photo);

  // Tilt high frames toward the visitor's eye so the photo is not seen at a grazing angle.
  if (st.centerY - st.groundY > 4) {
    const eye = st.groundY + 1.65;
    const dist = Math.hypot(st.view.x - st.x, st.view.z - st.z) || 1;
    panel.rotation.x = Math.atan2(st.centerY - eye, dist);
  }

  // Soft glow halo behind the photo.
  const glowMat = new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xffe2a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0.5 });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.set(Math.max(W, H) * 2.4, Math.max(W, H) * 2.4, 1);
  glow.position.z = -0.2;
  panel.add(glow);

  // Light shaft behind the frame, from the ground to just above it.
  const beamH = Math.max(3.4, rise + H / 2 + 1.4);
  const beamGeo = new THREE.CylinderGeometry(0.3, 0.95, beamH, 20, 1, true);
  beamGeo.translate(0, beamH / 2, 0);
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: false,
    uniforms: {
      uTime: beamTime, uIntensity: { value: 0.3 }, uPulse: { value: 1 }, uPhase: { value: st.index * 1.7 },
      uColor: { value: new THREE.Color(1.0, 0.86, 0.52) }, uH: { value: beamH },
    },
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0, -1.0);
  beam.renderOrder = 3;
  beam.frustumCulled = false;
  root.add(beam);

  return {
    root, beamMat, glowMat, photoMat,
    setSeen(seen) {
      beamMat.uniforms.uIntensity.value = seen ? 0.07 : 0.3;
      beamMat.uniforms.uPulse.value = seen ? 0 : 1;
      glowMat.opacity = seen ? 0.14 : 0.5;
    },
    dispose() {
      panelGeo.dispose(); standGeo?.dispose(); beamGeo.dispose(); photo.geometry.dispose();
      woodMat.dispose(); photoMat.dispose(); glowMat.dispose(); beamMat.dispose();
    },
  };
}
