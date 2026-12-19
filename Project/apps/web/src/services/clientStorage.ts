export type StorageArea = 'local' | 'session';

function getStorage(area: StorageArea): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return area === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readStorage(key: string, area: StorageArea = 'local'): string | null {
  const store = getStorage(area);
  if (!store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string, area: StorageArea = 'local'): boolean {
  const store = getStorage(area);
  if (!store) return false;
  try {
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(key: string, area: StorageArea = 'local'): void {
  const store = getStorage(area);
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // Ignore storage privacy/quota errors
  }
}

export function readJsonStorage<T>(key: string, area: StorageArea = 'local'): T | null {
  const raw = readStorage(key, area);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJsonStorage(key: string, value: unknown, area: StorageArea = 'local'): boolean {
  try {
    return writeStorage(key, JSON.stringify(value), area);
  } catch {
    return false;
  }
}
