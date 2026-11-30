import * as THREE from 'three';
import { shaderUniforms, MAX_SPOTS } from '../shaders/shared.js';
import { resolveState } from './state.js';
import { resolveSpots } from './spots.js';
import { createSkyDome } from './sky.js';
import { createLightShafts } from './shafts.js';
import { createParticles } from './particles.js';

const SHADOW_MAP = { high: 2048, medium: 1024, low: 0 };
const U = shaderUniforms;

const _c = new THREE.Color();
const _v2 = new THREE.Vector2();
const _lx = new THREE.Vector3();
const _ly = new THREE.Vector3();
const _tp = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/**
 * Builds the whole atmosphere from a data preset (schema in state.js): sky, height fog, sun + hemisphere
 * light, shadows by quality, light shafts, particles, ACES tone mapping and colour grading.
 * A different biome only needs a different preset object.
 *
 * @param {{
 *  scene: THREE.Scene, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer,
 *  quality: 'high'|'medium'|'low', preset: object,
 *  terrain: {heightAt:(x:number,z:number)=>number, trailCurve?: THREE.Curve<THREE.Vector3>}
 * }} o
 * @returns {{
 *  update: (elapsed: number) => void,
 *  setTimeOfDay: (t: number) => void,
 *  getTimeOfDay: () => number,
 *  setTopoMix: (m: number) => void,
 *  getTopoMix: () => number,
 *  setQuality: (q: 'high'|'medium'|'low') => void,
 *  spots: {x:number,z:number,y:number,radius:number}[],
 *  dispose: () => void
 * }}
 */
export function createAtmosphere({ scene, camera, renderer, quality, preset, terrain }) {
  let state = resolveState(preset);
  const spots = resolveSpots(state.shafts.spots, terrain);
  const sunDir = new THREE.Vector3();

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene.fog = new THREE.FogExp2(state.fog.color, 0.01); // enables USE_FOG; the density comes from uFogH
  scene.background = new THREE.Color(state.fog.color);

  const sky = createSkyDome(scene);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(sun, sun.target, hemi);
  const shafts = createLightShafts(spots, terrain);
  scene.add(shafts.group);
  const particles = createParticles(spots, quality, state.particles.count);
  scene.add(particles.points);

  for (let i = 0; i < MAX_SPOTS; i++) {
    const s = spots[i];
    if (s) U.uSpots.value[i].set(s.x, s.z, s.radius, s.y); else U.uSpots.value[i].set(0, 0, 0, 0);
  }
  U.uSpotCount.value = spots.length;

  let shadowSize = 0;
  function applyShadows(q) {
    const size = SHADOW_MAP[q] ?? 0;
    renderer.shadowMap.enabled = size > 0;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = size > 0;
    shadowSize = size;
    if (size > 0) {
      const d = state.shadows.distance;
      const cam = sun.shadow.camera;
      cam.left = -d; cam.right = d; cam.top = d; cam.bottom = -d;
      cam.near = 1; cam.far = 400;
      cam.updateProjectionMatrix();
      if (sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
      sun.shadow.bias = state.shadows.bias;
      sun.shadow.normalBias = state.shadows.normalBias;
    }
  }

  function applyState() {
    const s = state;
    const az = THREE.MathUtils.degToRad(s.sun.azimuth), el = THREE.MathUtils.degToRad(s.sun.elevation);
    sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    sun.color.set(s.sun.color);
    sun.intensity = s.sun.intensity;
    hemi.color.set(s.hemi.sky);
    hemi.groundColor.set(s.hemi.ground);
    hemi.intensity = s.hemi.intensity;
    renderer.toneMappingExposure = s.grade.exposure;

    scene.fog.color.set(s.fog.color);
    scene.background.set(s.fog.color);
    U.uFogH.value.set(s.fog.density, s.fog.heightFalloff, s.fog.baseHeight, s.fog.haze);
    U.uFogSun.value.set(sunDir.x, sunDir.y, sunDir.z, s.fog.sunScatter);
    _c.set(s.fog.sunColor).getRGB(U.uFogSunColor.value, THREE.SRGBColorSpace);
    U.uSunDir.value.copy(sunDir);
    U.uSunColor.value.set(s.sun.color);
    U.uSkyTop.value.set(s.sky.top);
    U.uSkyHorizon.value.set(s.sky.horizon);

    U.uGrade.value.set(s.grade.saturation, s.grade.contrast, 0, 0);
    _c.set(s.grade.tint); U.uGradeTint.value.set(_c.r, _c.g, _c.b);
    _c.set(s.grade.lift); U.uGradeLift.value.set(_c.r, _c.g, _c.b);

    const wd = THREE.MathUtils.degToRad(s.wind.direction);
    U.uWind.value.set(Math.cos(wd), Math.sin(wd), s.wind.speed, s.wind.gust);
    sky.setState(s, sunDir);
    shafts.setState(s, sunDir);
    particles.setState(s);
    applyShadows(quality);
    applyCanopy();
  }

  // The canopy dapple fakes tree shade; with real shadow maps (and canopy.shadowAware) it is reduced to avoid double darkening.
  function applyCanopy() {
    const c = state.canopy;
    const k = c.shadowAware && renderer.shadowMap.enabled ? c.shadowAwareScale : 1;
    U.uCanopy.value.set(c.shade * k, c.scale, c.speed, c.pool);
  }
  // Topo mode: background / fog colour drift to flat paper, shafts and particles fade. Fog density, the sky dome and
  // the terrain read uTopoMix in their shaders.
  const paper = new THREE.Color();
  function applyTopoMix() {
    const m = U.uTopoMix.value;
    const p = U.uTopoPaper.value;
    paper.setRGB(p.r, p.g, p.b, THREE.SRGBColorSpace);
    const bg = Math.min(1, m * 2.5); // the margin around the terrain stays paper until the very end of the dive
    scene.background.set(state.fog.color).lerp(paper, bg);
    scene.fog.color.set(state.fog.color).lerp(paper, bg);
    shafts.setFade(1 - Math.min(1, m * 1.6));
    particles.setFade(1 - Math.min(1, m * 1.6));
  }
  applyState();
  applyTopoMix();

  return {
    spots,
    update(elapsed) {
      U.uTime.value = elapsed;
      sky.update(camera);
      // The shadow frustum follows the viewer, snapped to whole shadow texels in light space (no shimmer, no allocations).
      _tp.set(camera.position.x, camera.position.y - 1.6, camera.position.z);
      if (shadowSize > 0) {
        _lx.crossVectors(UP, sunDir).normalize();
        _ly.crossVectors(sunDir, _lx);
        const texel = (2 * state.shadows.distance) / shadowSize;
        const px = Math.round(_tp.dot(_lx) / texel) * texel;
        const py = Math.round(_tp.dot(_ly) / texel) * texel;
        const pz = _tp.dot(sunDir);
        _tp.set(0, 0, 0).addScaledVector(_lx, px).addScaledVector(_ly, py).addScaledVector(sunDir, pz);
      }
      sun.target.position.copy(_tp);
      sun.position.set(_tp.x + sunDir.x * 150, _tp.y + sunDir.y * 150, _tp.z + sunDir.z * 150);
      sun.target.updateMatrixWorld();
      renderer.getDrawingBufferSize(_v2);
      particles.update(camera, _v2.y);
    },
    setTimeOfDay(t) { state = resolveState(preset, t); applyState(); applyTopoMix(); },
    /** Topo mode blend: 0 = normal look, 1 = flat paper map (shared with the terrain and foliage shaders). */
    setTopoMix(m) { U.uTopoMix.value = Math.min(1, Math.max(0, m)); applyTopoMix(); },
    getTopoMix() { return U.uTopoMix.value; },
    getTimeOfDay() { return state.timeOfDay.value; },
    setQuality(q) { quality = q; applyShadows(q); applyCanopy(); },
    dispose() {
      scene.remove(sun, sun.target, hemi, shafts.group, particles.points);
      sun.shadow.map?.dispose();
      sky.dispose();
      shafts.dispose();
      particles.dispose();
      renderer.shadowMap.enabled = false;
      renderer.toneMapping = THREE.NoToneMapping;
    },
  };
}
