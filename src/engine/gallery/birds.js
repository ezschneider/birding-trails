/**
 * @typedef {object} Bird
 * @property {string} id
 * @property {string} file
 * @property {string} commonName
 * @property {string} scientificName
 * @property {string} [location]
 * @property {string} [date] ISO date (YYYY-MM-DD)
 * @property {string} [note]
 * @property {string} habitat ground|understory|trunk|canopy|water|clearing|open-field|sky
 * @property {string} [song]
 * @property {string} thumbUrl resolved URL of the in-scene thumbnail
 * @property {string} fullUrl resolved URL of the full resolution photo
 */

const cache = new Map();

/**
 * Loads and normalises a trail's birds.json (cached per URL).
 * @param {string} dataUrl path relative to public/ (the trail's `dataUrl`)
 * @returns {Promise<Bird[]>} empty list when the file cannot be loaded
 */
export function loadBirds(dataUrl) {
  if (!cache.has(dataUrl)) cache.set(dataUrl, fetchBirds(dataUrl));
  return cache.get(dataUrl);
}

async function fetchBirds(dataUrl) {
  const base = import.meta.env.BASE_URL;
  const dir = base + dataUrl.replace(/[^/]*$/, '');
  try {
    const res = await fetch(base + dataUrl);
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map((b) => ({
      ...b,
      thumbUrl: dir + 'thumbs/' + b.file,
      fullUrl: dir + b.file,
    }));
  } catch (err) {
    console.error('birds.json', err);
    return [];
  }
}
