import { PHOTO, RIDGES } from './about-ridges.js';
import { mulberry32 } from './branches.js';

/**
 * "Sobre mim" portrait that dissolves into the notebook: the mountain ridgelines traced from the photo (about-ridges.js)
 * are drawn as ink lines over it and continue past its edges onto the paper, while the photo's sky and far ranges fade
 * out (CSS mask driven by --d on the figure). Scroll-scrubbed by the decor module.
 */
const NS = 'http://www.w3.org/2000/svg';
export const EXTEND = { left: 520, right: 200 }; // how far (photo px) ridges continue past each edge

/** Continues a ridge past a photo edge: keeps its last slope, flattening, with a gentle fractal undulation. */
function extend(pts, dir, len, rnd) {
  const end = dir < 0 ? pts[0] : pts[pts.length - 1];
  const ref = dir < 0 ? pts[Math.min(5, pts.length - 1)] : pts[Math.max(0, pts.length - 6)];
  let slope = (end[1] - ref[1]) / (end[0] - ref[0] || 1);
  slope = Math.max(-0.35, Math.min(0.35, slope));
  const a1 = 7 + rnd() * 10, f1 = 0.01 + rnd() * 0.01, a2 = 2.5 + rnd() * 3.5, f2 = 0.035 + rnd() * 0.03, ph = rnd() * 6;
  const out = [];
  let y = end[1];
  for (let d = 6; d <= len; d += 6) {
    slope *= 0.97;
    y += slope * 6 * dir;
    const wave = a1 * (Math.sin(f1 * d + ph) - Math.sin(ph)) + a2 * Math.sin(f2 * d + ph * 2);
    out.push([end[0] + dir * d, y + wave + d * 0.03]);
  }
  return dir < 0 ? out.reverse() : out;
}

/**
 * Builds the ridge overlay for the about figure (same coordinate space as the photo, overflowing it).
 * @returns {SVGSVGElement}
 */
export function buildAboutSketch() {
  const rnd = mulberry32(960);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'about-ridges');
  svg.setAttribute('viewBox', `0 0 ${PHOTO.w} ${PHOTO.h}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('aria-hidden', 'true');
  const x0 = -EXTEND.left, x1 = PHOTO.w + EXTEND.right, span = x1 - x0;
  const o = (x) => ((x - x0) / span).toFixed(3);
  // Lines fade out as they travel away from the photo onto the paper.
  svg.innerHTML = `<defs><linearGradient id="ridge-fade" gradientUnits="userSpaceOnUse" x1="${x0}" y1="0" x2="${x1}" y2="0">
<stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="${o(-30)}" stop-color="#fff" stop-opacity="1"/>
<stop offset="${o(PHOTO.w + 10)}" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<mask id="ridge-mask" maskUnits="userSpaceOnUse" x="${x0}" y="0" width="${span}" height="${PHOTO.h}"><rect x="${x0}" y="0" width="${span}" height="${PHOTO.h}" fill="url(#ridge-fade)"/></mask></defs>`;
  const g = document.createElementNS(NS, 'g');
  g.setAttribute('mask', 'url(#ridge-mask)');
  // Short fragments read as stray dashes on paper: keep only ridges that span a real stretch of the range.
  for (const r of RIDGES.filter((q) => q.pts[q.pts.length - 1][0] - q.pts[0][0] >= 90)) {
    const pts = [
      ...(r.extendLeft ? extend(r.pts, -1, EXTEND.left, rnd) : []),
      ...r.pts,
      ...(r.extendRight ? extend(r.pts, 1, EXTEND.right, rnd) : []),
    ];
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L'));
    p.setAttribute('class', 'ridge');
    p.style.setProperty('--w', String(r.weight));
    g.appendChild(p);
  }
  svg.appendChild(g);
  return svg;
}
