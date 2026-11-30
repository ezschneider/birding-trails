// Builds public/og.jpg (1200x630): the hero photo with the site title set in IM Fell English.
// Text is converted to vector paths with opentype.js, so no system fonts are needed.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import opentype from 'opentype.js';

const W = 1200, H = 630;
const font = (pkg, file) => {
  const buf = fs.readFileSync(path.resolve('node_modules/@fontsource', pkg, 'files', file));
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
};
const fell = font('im-fell-english', 'im-fell-english-latin-400-normal.woff');
const mono = font('courier-prime', 'courier-prime-latin-400-normal.woff');

/** @returns {string} SVG path element for a line of text with its baseline at (x, y) */
function line(f, text, x, y, size, fill) {
  return `<path d="${f.getPath(text, x, y, size).toPathData(2)}" fill="${fill}"/>`;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
<defs><linearGradient id="s" x1="0" x2="1" y1="0" y2="0">
<stop offset="0" stop-color="#0d130f" stop-opacity=".88"/><stop offset=".55" stop-color="#0d130f" stop-opacity=".45"/><stop offset="1" stop-color="#0d130f" stop-opacity="0"/>
</linearGradient></defs>
<rect width="${W}" height="${H}" fill="url(#s)"/>
${line(mono, 'DIÁRIO DE CAMPO · DOMINGOS MARTINS, ES', 72, 214, 20, '#d9d3c3')}
${line(fell, 'Trilhas de quem', 68, 322, 88, '#f2eee4')}
${line(fell, 'para para ouvir', 68, 414, 88, '#f2eee4')}
${line(mono, 'Ezequiel Schneider Reinholtz', 72, 520, 22, '#b9b29f')}
</svg>`;

const hero = await sharp('public/brand/hero-bw-1920.jpg').resize({ width: W }).extract({ left: 0, top: 24, width: W, height: H }).toBuffer();
await sharp(hero).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 86, mozjpeg: true }).toFile('public/og.jpg');
console.log('public/og.jpg');
