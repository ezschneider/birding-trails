// Writes photos/thumbs/<file> (max 800 px wide, JPEG q82) for every public/trails/*/photos/birds.json.
// Thumbnails are what the 3D scene loads; the full photo is fetched only when a station is opened.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const WIDTH = 800;
const trailsDir = path.resolve('public/trails');
if (fs.existsSync(trailsDir)) {
  for (const id of fs.readdirSync(trailsDir)) {
    const photosDir = path.join(trailsDir, id, 'photos');
    const json = path.join(photosDir, 'birds.json');
    if (!fs.existsSync(json)) continue;
    const birds = JSON.parse(fs.readFileSync(json, 'utf8'));
    const thumbsDir = path.join(photosDir, 'thumbs');
    fs.mkdirSync(thumbsDir, { recursive: true });
    for (const b of birds) {
      const src = path.join(photosDir, b.file);
      const dst = path.join(thumbsDir, b.file);
      if (!fs.existsSync(src)) { console.warn('missing photo', src); continue; }
      if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs) {
        const [a, o] = await Promise.all([sharp(dst).metadata(), sharp(src).metadata()]);
        if (a.width === Math.min(WIDTH, o.width)) continue; // up to date
      }
      await sharp(src).rotate().resize({ width: WIDTH, withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(dst);
      console.log('thumb', path.relative(process.cwd(), dst));
    }
  }
}
