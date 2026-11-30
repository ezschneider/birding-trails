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

// --- Landing page images -------------------------------------------------------------------------------------------
// AVIF + WebP + JPEG at 640/1280/1920 (never above the source width; the source width itself is added when it is not
// one of the steps). No sharpening, the film grain stays. Outputs are gitignored build artefacts.
const FORMATS = (avifQ, webpQ) => [
  ['avif', (s) => s.avif({ quality: avifQ, effort: 6, chromaSubsampling: '4:2:0' })],
  ['webp', (s) => s.webp({ quality: webpQ, effort: 5 })],
  ['jpg', (s) => s.jpeg({ quality: 82, mozjpeg: true })],
];
const STEPS = [640, 1280, 1920];
const SKIP = new Set(['hero-bw-1280']); // same picture as hero-bw-1920 at a smaller size: the resized variants cover it

/** @returns {number[]} output widths for a source of the given width */
function widthsFor(srcWidth) {
  const w = STEPS.filter((s) => s <= srcWidth);
  if (!w.includes(srcWidth) && srcWidth < STEPS[STEPS.length - 1]) w.push(srcWidth);
  return w;
}

/** @returns {number} modification time in ms, 0 when the file cannot be read */
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };

async function emitSet(src, outDir, name, widths, avifQ = 70, webpQ = 70) {
  for (const w of widths) {
    for (const [ext, encode] of FORMATS(avifQ, webpQ)) {
      const dst = path.join(outDir, `${name}-${w}.${ext}`);
      if (mtime(dst) >= mtime(src)) continue;
      const info = await encode(sharp(src).rotate().resize({ width: w, withoutEnlargement: true })).toFile(dst);
      console.log('brand', path.relative(process.cwd(), dst), (info.size / 1024).toFixed(0) + ' KB');
    }
  }
}

const brandDir = path.resolve('public/brand');
if (fs.existsSync(brandDir)) {
  const outDir = path.join(brandDir, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const sizes = {};
  for (const file of fs.readdirSync(brandDir)) {
    const name = path.basename(file, path.extname(file));
    if (!/\.jpe?g$/i.test(file) || SKIP.has(name)) continue; // folders such as previous/ have no .jpg extension and are skipped
    const src = path.join(brandDir, file);
    const meta = await sharp(src).metadata();
    const widths = widthsFor(meta.width);
    await emitSet(src, outDir, name, widths);
    sizes[name] = { width: meta.width, height: meta.height, widths };
  }
  fs.writeFileSync(path.join(outDir, 'sizes.json'), JSON.stringify(sizes, null, 1));
}

// Featured photos (birds.json "featured": true) for the landing page: 640 and up to 1280 px, plus a size manifest.
if (fs.existsSync(trailsDir)) {
  for (const id of fs.readdirSync(trailsDir)) {
    const photosDir = path.join(trailsDir, id, 'photos');
    const json = path.join(photosDir, 'birds.json');
    if (!fs.existsSync(json)) continue;
    const outDir = path.join(photosDir, 'thumbs');
    const manifest = {};
    for (const b of JSON.parse(fs.readFileSync(json, 'utf8'))) {
      const src = path.join(photosDir, b.file);
      if (!b.featured || !fs.existsSync(src)) continue;
      const meta = await sharp(src).metadata();
      const swap = (meta.orientation ?? 1) >= 5;
      const [w0, h0] = swap ? [meta.height, meta.width] : [meta.width, meta.height];
      const widths = [640, 1280].filter((s) => s < w0);
      widths.push(Math.min(1280, w0));
      const uniq = [...new Set(widths)];
      await emitSet(src, outDir, b.id, uniq, 64, 80);
      manifest[b.id] = { width: w0, height: h0, widths: uniq };
    }
    fs.writeFileSync(path.join(outDir, 'featured.json'), JSON.stringify(manifest, null, 1));
  }
}
