/**
 * Trail registry. Each trail's code is loaded lazily as its own chunk.
 * `lengthKm`: walkable length of the trail line; `biomeKey`: i18n key of the biome name; `topo`: optional topographic
 * map image (relative to public/) and `topoPath`: optional JSON with the trail path for the SVG overlay.
 * @type {{id:string, titleKey:string, biomeKey:string, lengthKm:number, cover:string, topo?:string, topoPath?:string, dataUrl:string, load:() => Promise<{default: object}>}[]}
 */
export const trails = [
  {
    id: 'atlantic-forest',
    titleKey: 'trails.atlanticForest.title',
    biomeKey: 'home.trails.biome.atlanticForest',
    lengthKm: 0.36,
    cover: 'trails/atlantic-forest/cover.jpg',
    topo: 'trails/atlantic-forest/topo.webp',
    topoPath: 'trails/atlantic-forest/topo-path.json',
    dataUrl: 'trails/atlantic-forest/photos/birds.json',
    load: () => import('./atlantic-forest/index.js'),
  },
];
