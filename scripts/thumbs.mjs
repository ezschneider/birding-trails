// Writes photos/thumbs/<file> (max 480 px wide) for every public/trails/*/photos/birds.json.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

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
      if (fs.existsSync(dst) && fs.statSync(dst).mtimeMs >= fs.statSync(src).mtimeMs) continue;
      await sharp(src).resize({ width: 480, withoutEnlargement: true }).jpeg({ quality: 80 }).toFile(dst);
      console.log('thumb', path.relative(process.cwd(), dst));
    }
  }
}
