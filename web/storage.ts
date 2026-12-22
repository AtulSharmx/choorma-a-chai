// localStorage and sessionStorage can throw or be empty (private mode, cleared data); the app must work without them.
/** What was saved, or the fallback if it is missing, broken or a different kind of thing than expected. */
function parse<T>(v: string | null, fallback: T): T {
  const saved = v ? JSON.parse(v) : null;
  if (saved === null) return fallback;
  const sameKind = fallback === null || (typeof saved === typeof fallback && Array.isArray(saved) === Array.isArray(fallback));
  return sameKind ? saved : fallback;
}

export function load<T>(key: string, fallback: T): T {
  try {
    return parse(localStorage.getItem(key), fallback);
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore: only a convenience
  }
}

// sessionStorage: for this browser tab only (the table from the QR the customer scanned).
export function loadSession<T>(key: string, fallback: T): T {
  try {
    return parse(sessionStorage.getItem(key), fallback);
  } catch {
    return fallback;
  }
}

export function saveSession(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore: only a convenience
  }
}
