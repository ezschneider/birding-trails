import messages from './pt-BR.js';

/**
 * Looks up a dotted key and replaces {name} placeholders.
 * @param {string} key e.g. 'trail.enter'
 * @param {Record<string, string|number>} [vars]
 * @returns {string}
 */
export function t(key, vars) {
  let v = messages;
  for (const part of key.split('.')) {
    v = v == null ? undefined : v[part];
  }
  if (typeof v !== 'string') return key;
  if (!vars) return v;
  return v.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
