/**
 * Atlantic Forest ambience preset (pure data; levels 0..1, frequencies in Hz, times in seconds).
 * Bird songs are not listed here: they come from birds.json `song` files in public/trails/<id>/songs/.
 */
export default {
  master: 0.8,
  wind: { level: 0.09, lowpass: [380, 1200], gustSpeed: 0.1 },
  stream: { level: 0.18, maxDistance: 20, freq: 1900 },
  insects: {
    cicada: { level: 0.03, freq: 4300, rate: 34 },
    crickets: { level: 0.045, freq: 5200, gap: [0.6, 2.4] },
  },
  chirps: { level: 0.09, interval: [5, 13], freq: [2200, 5600] },
  songs: { range: 25, gap: [6, 16], gain: 1.2, preload: 45 },
};
