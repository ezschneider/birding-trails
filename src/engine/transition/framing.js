import * as THREE from 'three';
import { topoUniforms } from '../shaders/topo.js';

/**
 * Overhead ("map") camera framing shared by the pre-rendered `topo.webp`, the live canvas and the SVG overlay.
 * The camera looks straight down from `(x, y, z)` with screen-up = world -Z (north) and screen-right = +X. It is a plain
 * perspective camera whose distance is fixed by the image: a viewport wider than the image shows a vertical slice of it
 * (width matched, like CSS `object-fit: cover`), a taller one shows the full height with the sides cropped, so canvas
 * and image line up pixel for pixel at any window size.
 *
 * @typedef {object} TopoFraming
 * @property {number} x camera x (world metres) = centre of the framed area
 * @property {number} y camera height (metres)
 * @property {number} z camera z
 * @property {number} groundY reference plane height (mean terrain height) the extents below refer to
 * @property {number} aspect image width / height
 * @property {number} fov vertical field of view in degrees at the image aspect
 * @property {number} width world metres covered by the image width at groundY
 * @property {number} depth world metres covered by the image height at groundY
 * @property {number} [contourStep] metres between contour lines of the map (default 4)
 * @property {number} [imageWidth] pixel size of the rendered image (line widths are defined in these pixels)
 * @property {number} [imageHeight]
 */

/** Line widths of the paper map in image pixels: thin contour, index contour, hillshade strength, trail. See `topoUniforms.uTopoLine`. */
export const TOPO_IMAGE_LINES = Object.freeze([2.4, 4.2, 0.06, 3]);

/**
 * Writes the map style of a framing into the shared topo uniforms: contour spacing and the edge vignette (the lines
 * fade toward the border of the image, which also hides the far, coarsely tessellated terrain).
 * @param {TopoFraming} f
 */
export function applyTopoStyle(f) {
  topoUniforms.uContourStep.value = f.contourStep ?? 4;
  topoUniforms.uTopoVignette.value.set(f.x, f.z, f.width * 0.5 * 0.86, f.depth * 0.5 * 1.12);
}

/**
 * Scales `uTopoLine` so a canvas of `bufferW x bufferH` device pixels draws the same contour weights as the image does
 * once it is shown with `object-fit: cover` in that canvas.
 * @param {{value: {set: Function}}} uniform `topoUniforms.uTopoLine`
 * @param {TopoFraming} f
 * @param {number} bufferW
 * @param {number} bufferH drawing buffer size in device pixels
 */
export function setTopoLineScale(uniform, f, bufferW, bufferH) {
  const k = Math.max(bufferW / (f.imageWidth || 2400), bufferH / (f.imageHeight || 1500));
  uniform.value.set(TOPO_IMAGE_LINES[0] * k, TOPO_IMAGE_LINES[1] * k, TOPO_IMAGE_LINES[2], TOPO_IMAGE_LINES[3] * k);
}

const DEG = Math.PI / 180;

/**
 * Frames a set of XZ points (trail, stations) at the given image aspect with a relative margin.
 * @param {{minX:number,maxX:number,minZ:number,maxZ:number}} box area that must be visible
 * @param {{aspect?: number, groundY?: number, fov?: number, margin?: number}} [o]
 *   aspect: image width/height (default 1.6), fov: vertical degrees (default 22, low perspective distortion), margin: fraction added on each side
 * @returns {TopoFraming}
 */
export function computeTopoFraming(box, o = {}) {
  const aspect = o.aspect ?? 1.6;
  const fov = o.fov ?? 22;
  const margin = o.margin ?? 0.22;
  const bw = Math.max(1, box.maxX - box.minX), bd = Math.max(1, box.maxZ - box.minZ);
  // Smallest area of the image aspect that contains the padded box.
  const depth = Math.max(bd * (1 + 2 * margin), (bw * (1 + 2 * margin)) / aspect);
  const width = depth * aspect;
  const groundY = o.groundY ?? 0;
  const y = groundY + depth / (2 * Math.tan(fov * DEG * 0.5));
  return { x: (box.minX + box.maxX) / 2, y, z: (box.minZ + box.maxZ) / 2, groundY, aspect, fov, width, depth };
}

/**
 * Vertical field of view (degrees) that makes a viewport of `aspect` show the framing exactly like `object-fit: cover`.
 * @param {TopoFraming} f
 * @param {number} aspect viewport width / height
 * @returns {number}
 */
export function topoFovFor(f, aspect) {
  const dist = f.y - f.groundY;
  const visibleDepth = aspect >= f.aspect ? f.width / aspect : f.depth;
  return 2 * Math.atan(visibleDepth / (2 * dist)) / DEG;
}

/** Far plane that keeps the whole framed area in view from the overhead camera. @param {TopoFraming} f */
export function topoFarFor(f) { return (f.y - f.groundY) * 1.5 + 200; }

/**
 * Puts a camera into the overhead pose of a framing for a viewport aspect (no allocation).
 * @param {THREE.PerspectiveCamera} camera
 * @param {TopoFraming} f
 * @param {number} [aspect] viewport aspect (default `camera.aspect`)
 */
export function setTopoCamera(camera, f, aspect = camera.aspect) {
  camera.position.set(f.x, f.y, f.z);
  camera.up.set(0, 0, -1);
  camera.lookAt(f.x, f.groundY, f.z);
  camera.fov = topoFovFor(f, aspect);
  camera.far = Math.max(camera.far, topoFarFor(f));
  camera.updateProjectionMatrix();
}

/**
 * Projects a world point to image pixels of a W x H image rendered with the framing.
 * @param {TopoFraming} f
 * @param {number} x world x
 * @param {number} y world height
 * @param {number} z world z
 * @param {number} W image width in px
 * @param {number} H image height in px
 * @param {{x:number,y:number}} out
 * @returns {{x:number,y:number}} out
 */
export function projectToTopo(f, x, y, z, W, H, out) {
  const dist = f.y - y;                       // camera to the point along the view axis
  const k = (f.y - f.groundY) / dist;         // perspective scale relative to the reference plane
  out.x = (0.5 + ((x - f.x) * k) / f.width) * W;
  out.y = (0.5 + ((z - f.z) * k) / f.depth) * H;
  return out;
}
