// Tiles shots/transition-*.png into shots/transition-sheet.png (debug aid).
import sharp from 'sharp';
const names = [0, 20, 33, 40, 50, 66, 80, 100];
const w = 720, h = 450;
const tiles = await Promise.all(names.map(async (n, i) => ({ input: await sharp(`shots/transition-${n}.png`).resize(w, h).toBuffer(), left: (i % 2) * w, top: Math.floor(i / 2) * h })));
await sharp({ create: { width: w * 2, height: h * 4, channels: 3, background: '#888' } }).composite(tiles).png().toFile('shots/transition-sheet.png');
