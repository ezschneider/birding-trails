// Writes a text-free placeholder cover (forest gradient with soft leaf shapes) to the given path.
import sharp from 'sharp';

const out = process.argv[2];
if (!out) { console.error('usage: node scripts/cover-placeholder.mjs <out.jpg>'); process.exit(1); }
let leaves = '';
let s = 11;
const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
for (let i = 0; i < 46; i++) {
  const x = rnd() * 1200, y = rnd() * 800, r = 40 + rnd() * 90, a = Math.round(rnd() * 180);
  const g = Math.round(70 + rnd() * 60);
  leaves += `<ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="${(r * 0.38).toFixed(0)}" ry="${r.toFixed(0)}" transform="rotate(${a} ${x.toFixed(0)} ${y.toFixed(0)})" fill="rgb(30,${g},50)" opacity="${(0.25 + rnd() * 0.35).toFixed(2)}"/>`;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6b0"/><stop offset="0.45" stop-color="#5f8f4a"/><stop offset="1" stop-color="#16301f"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>${leaves}</svg>`;
await sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toFile(out);
console.log('cover', out);
// Mark it as generated so scripts/cover.mjs may replace it later.
const { createHash } = await import('node:crypto');
const { readFileSync, writeFileSync } = await import('node:fs');
const { dirname, join } = await import('node:path');
writeFileSync(join(dirname(out), '.cover-generated'), JSON.stringify({ sha256: createHash('sha256').update(readFileSync(out)).digest('hex') }) + '\n');
