import { BACKDROP_TILESETS, backdropPaint } from '../../engine/flora-kit/index.js';

const { crown, trunk } = backdropPaint;
const base = BACKDROP_TILESETS.rainforest;

/** Ragged multi-lobed crown with a few drooping clumps underneath (no flat disc / mushroom silhouette). */
function lobedCrown(g, rng, cx, cy, r, v, lobes) {
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * Math.PI * 2 + rng();
    const d = r * (0.35 + 0.4 * rng());
    const lr = r * (0.38 + 0.2 * rng());
    crown(g, rng, cx + Math.cos(a) * d * 1.3, cy + Math.sin(a) * d * 0.55 - r * 0.1, lr, v * (0.92 + 0.16 * rng()), 0.85);
  }
  crown(g, rng, cx, cy - r * 0.15, r * 0.6, v * 1.05, 0.8);
  for (let i = 0; i < 4; i++) crown(g, rng, cx + (rng() - 0.5) * r * 1.8, cy + r * (0.25 + 0.3 * rng()), r * 0.2, v * 0.85, 0.9);
}

/**
 * Atlantic Forest backdrop silhouettes: the stock rainforest recipe with the flat-topped emergent replaced by
 * lobed, ragged crowns, and a thin understory band (the dark base band read as black wedges from the rim).
 */
export default {
  ...base,
  id: 'atlantic-forest',
  understory: 0.05,
  wall: base.wall.map((e) => {
    if (e.height[0] === 0.8) { // emergent
      return {
        ...e,
        draw(g, rng, { x, y, h, v }) {
          const r = h * 0.2;
          trunk(g, x, y, y - h + r, h * 0.028, v * 0.8, 0, 2.4);
          lobedCrown(g, rng, x, y - h + r * 0.7, r * 1.35, v, 5);
        },
      };
    }
    if (e.height[0] === 0.5) { // broadleaf tree
      return {
        ...e,
        draw(g, rng, { x, y, h, v, u }) {
          const r = h * (0.17 + 0.07 * rng());
          trunk(g, x, y, y - h + r * 1.1, Math.max(2, h * 0.03), v * 0.85, (rng() - 0.5) * 8 * u);
          lobedCrown(g, rng, x, y - h + r * 0.9, r, v, 3);
        },
      };
    }
    return e;
  }),
};

/**
 * Ridge / far layers: a continuous cauliflower-like canopy mass (overlapping lobed crowns from the ground up, no
 * visible trunks or gaps) with only a few emergent crowns poking above it.
 */
export const ridgeTileset = {
  ...base,
  id: 'atlantic-forest-ridge',
  understory: 0.04,
  count: 30,
  wall: [
    {
      weight: 9, height: [0.5, 0.82],
      draw(g, rng, { x, y, h, v }) {
        const r = h * 0.5;
        lobedCrown(g, rng, x, y - h * 0.5, r, v, 6);
        crown(g, rng, x, y - r * 0.3, r * 1.1, v * 0.85, 0.9); // fills the base so no ground gap shows
      },
    },
    {
      weight: 1.5, height: [0.88, 0.98],
      draw(g, rng, { x, y, h, v }) {
        const r = h * 0.16;
        crown(g, rng, x, y - h * 0.4, h * 0.42, v * 0.9, 0.9);
        trunk(g, x, y - h * 0.4, y - h + r, h * 0.02, v * 0.8, 0, 1.6);
        lobedCrown(g, rng, x, y - h + r * 0.8, r * 1.5, v, 5);
      },
    },
  ],
};
