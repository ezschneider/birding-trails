// Reads the camera data of every photo listed in public/trails/*/photos/birds.json and writes
// photos/exif.json keyed by file name: { camera, lens, focalLength, aperture, shutter, iso, dateTaken }.
// GPS and every other tag are deliberately dropped (only the whitelisted fields below are read).
// A `camera` object in a birds.json entry overrides these values at runtime (see docs/ADDING_A_TRAIL.md).
import fs from 'node:fs';
import path from 'node:path';
import exifr from 'exifr';

const MODELS = {
  'SONY ILCE-6700': 'Sony α6700', 'SONY ILCE-6600': 'Sony α6600', 'SONY ILCE-6400': 'Sony α6400',
  'SONY ILCE-6100': 'Sony α6100', 'SONY ILCE-7M4': 'Sony α7 IV', 'SONY ILCE-7M3': 'Sony α7 III',
  'SONY ILCE-7RM5': 'Sony α7R V', 'SONY ILCE-9M3': 'Sony α9 III', 'SONY ILCE-1': 'Sony α1',
  'NIKON CORPORATION NIKON Z 8': 'Nikon Z8', 'NIKON CORPORATION NIKON Z 9': 'Nikon Z9',
  'NIKON CORPORATION NIKON D500': 'Nikon D500', 'NIKON CORPORATION NIKON D850': 'Nikon D850',
  'Canon Canon EOS R5': 'Canon EOS R5', 'Canon Canon EOS R7': 'Canon EOS R7', 'Canon Canon EOS R6m2': 'Canon EOS R6 Mark II',
  'OM Digital Solutions OM-1': 'OM System OM-1', 'FUJIFILM X-T5': 'Fujifilm X-T5',
};

export function friendlyCamera(make, model) {
  const m = (make || '').trim(), d = (model || '').trim();
  if (!m && !d) return '';
  const hit = MODELS[`${m} ${d}`];
  if (hit) return hit;
  return `${m} ${d}`.trim();
}

function shutterText(t) {
  if (!(t > 0)) return '';
  if (t >= 0.5) return `${Number.isInteger(t) ? t : t.toFixed(1)} s`;
  const den = 1 / t;
  const rounded = den > 100 ? Math.round(den / 10) * 10 : Math.round(den);
  return `1/${rounded} s`;
}

function pick(tags, file) {
  const out = {
    camera: friendlyCamera(tags.Make, tags.Model),
    lens: (tags.LensModel || '').trim(),
    focalLength: tags.FocalLength ? `${Math.round(tags.FocalLength)} mm` : '',
    aperture: tags.FNumber ? `f/${Number(tags.FNumber.toFixed(1))}` : '',
    shutter: shutterText(tags.ExposureTime),
    iso: tags.ISO ? `ISO ${tags.ISO}` : '',
    dateTaken: tags.DateTimeOriginal instanceof Date ? tags.DateTimeOriginal.toISOString().slice(0, 10) : '',
  };
  if (!out.camera && !out.lens) console.warn('no camera data in', file);
  return out;
}

const trailsDir = path.resolve('public/trails');
if (fs.existsSync(trailsDir)) {
  for (const id of fs.readdirSync(trailsDir)) {
    const photosDir = path.join(trailsDir, id, 'photos');
    const json = path.join(photosDir, 'birds.json');
    if (!fs.existsSync(json)) continue;
    const birds = JSON.parse(fs.readFileSync(json, 'utf8'));
    const result = {};
    for (const b of birds) {
      const src = path.join(photosDir, b.file);
      if (!fs.existsSync(src)) continue;
      try {
        // `pick` whitelists the fields; gps:false keeps the location block from even being parsed.
        const tags = await exifr.parse(src, { gps: false, tiff: true, exif: true, ifd1: false, interop: false, xmp: false, icc: false, iptc: false });
        if (tags) result[b.file] = pick(tags, b.file);
      } catch (err) {
        console.warn('exif unreadable', b.file, err.message);
      }
    }
    const dst = path.join(photosDir, 'exif.json');
    const text = JSON.stringify(result, null, 2) + '\n';
    if (!fs.existsSync(dst) || fs.readFileSync(dst, 'utf8') !== text) fs.writeFileSync(dst, text);
    console.log('exif', path.relative(process.cwd(), dst), `(${Object.keys(result).length} photos)`);
  }
}
