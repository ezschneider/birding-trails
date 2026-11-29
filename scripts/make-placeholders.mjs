// Creates placeholder JPGs for birds.json entries (only when the file is missing) and the trail cover.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const trailsDir = path.resolve('public/trails');
const palette = ['#2f5d3a', '#3b6b5a', '#5b4a2e', '#35566e', '#6a4b5e', '#2d6a4f'];

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function makeImage(file, color, line1, line2, w = 1600, h = 1067) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="100%" height="100%" fill="${color}"/>
    <text x="50%" y="46%" text-anchor="middle" font-family="sans-serif" font-size="84" fill="#f2f6ee">${esc(line1)}</text>
    <text x="50%" y="56%" text-anchor="middle" font-family="sans-serif" font-style="italic" font-size="52" fill="#d4e2cf">${esc(line2)}</text>
  </svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toFile(file);
  console.log('created', path.relative(process.cwd(), file));
}

for (const id of fs.readdirSync(trailsDir)) {
  const photosDir = path.join(trailsDir, id, 'photos');
  const json = path.join(photosDir, 'birds.json');
  if (!fs.existsSync(json)) continue;
  const birds = JSON.parse(fs.readFileSync(json, 'utf8'));
  for (const [i, b] of birds.entries()) {
    const file = path.join(photosDir, b.file);
    if (!fs.existsSync(file)) await makeImage(file, palette[i % palette.length], b.commonName, b.scientificName);
  }
  const cover = path.join(trailsDir, id, 'cover.jpg');
  if (!fs.existsSync(cover)) await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="#2f5d3a"/></svg>')).jpeg().toFile(cover); // see scripts/cover-placeholder.mjs for a nicer one
}
