const key = (trailId) => `birding-trails.seen.${trailId}`;

/**
 * @param {string} trailId
 * @returns {Set<string>} ids of the birds already seen on this trail
 */
export function loadSeen(trailId) {
  try {
    const raw = JSON.parse(localStorage.getItem(key(trailId)) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

/**
 * @param {string} trailId
 * @param {Set<string>} seen
 */
export function saveSeen(trailId, seen) {
  try { localStorage.setItem(key(trailId), JSON.stringify([...seen])); } catch { /* storage unavailable */ }
}
