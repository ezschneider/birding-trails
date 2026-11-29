/**
 * Trail registry. Each trail's code is loaded lazily as its own chunk.
 * @type {{id:string, titleKey:string, cover:string, dataUrl:string, load:() => Promise<{default: object}>}[]}
 */
export const trails = [
  {
    id: 'atlantic-forest',
    titleKey: 'trails.atlanticForest.title',
    cover: 'trails/atlantic-forest/cover.jpg',
    dataUrl: 'trails/atlantic-forest/photos/birds.json',
    load: () => import('./atlantic-forest/index.js'),
  },
];
