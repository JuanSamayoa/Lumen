const PREFIX = 'lumen.';

/**
 * Reads and parses a JSON value from localStorage. Storage can throw in
 * private-browsing modes, so every access is defensive.
 */
export function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Serializes a value to localStorage. Returns false when the quota is exceeded
 * or storage is unavailable, so callers can decide how to react.
 */
export function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
