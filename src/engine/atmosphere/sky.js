import * as THREE from 'three';

/**
 * @typedef {Object} AtmospherePreset
 * @property {number} fogColor
 * @property {number} fogDensity
 * @property {number} skyTop
 * @property {number} skyHorizon
 * @property {number} sunColor
 * @property {number[]} sunDirection  direction towards the sun (x,y,z)
 * @property {number} hemiSky
 * @property {number} hemiGround
 */

/**
 * Creates a gradient sky dome, fog and lights from a preset and adds them to the scene.
 * @param {THREE.Scene} scene
 * @param {AtmospherePreset} preset
 * @returns {{update: (camera: THREE.Camera) => void, dispose: () => void}}
 */
export function createSky(scene, preset) {
  scene.background = new THREE.Color(preset.fogColor);
  scene.fog = new THREE.FogExp2(preset.fogColor, preset.fogDensity);

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(preset.skyTop) },
      horizon: { value: new THREE.Color(preset.skyHorizon) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 vDir; void main(){ float t = smoothstep(0.0, 0.6, vDir.y); gl_FragColor = vec4(mix(horizon, top, t), 1.0); }',
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  scene.add(dome);

  const sun = new THREE.DirectionalLight(preset.sunColor, 1.6);
  sun.position.fromArray(preset.sunDirection).multiplyScalar(100);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight(preset.hemiSky, preset.hemiGround, 0.9);
  scene.add(hemi);

  return {
    update(camera) { dome.position.copy(camera.position); },
    dispose() {
      scene.remove(dome, sun, hemi);
      dome.geometry.dispose();
      mat.dispose();
    },
  };
}
