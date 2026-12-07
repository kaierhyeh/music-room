import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'mr_cache:';

// Position-dependent, single-use or auth responses must never be replayed.
const EXCLUDED = [/^\/events\/nearby/, /^\/ws-tickets/, /^\/auth\//, /^\/health/];

export type CacheEntry<T = unknown> = { at: number; data: T };

export function isCacheable(path: string): boolean {
  return !EXCLUDED.some((re) => re.test(path));
}

function keyOf(baseURL: string, path: string) {
  return `${PREFIX}${baseURL.replace(/\/+$/, '')}${path}`;
}

export async function readCache<T>(baseURL: string, path: string): Promise<CacheEntry<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(keyOf(baseURL, path));
    return raw ? (JSON.parse(raw) as CacheEntry<T>) : null;
  } catch {
    return null;
  }
}

export async function writeCache(baseURL: string, path: string, data: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(keyOf(baseURL, path), JSON.stringify({ at: Date.now(), data }));
  } catch {
    // A full or unavailable storage must not break an online request.
  }
}

async function cacheKeys(): Promise<string[]> {
  return (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
}

export async function purgeOlderThan(maxAgeMs: number): Promise<void> {
  const keys = await cacheKeys();
  const limit = Date.now() - maxAgeMs;
  const old: string[] = [];
  for (const [key, raw] of await AsyncStorage.multiGet(keys)) {
    try {
      if (!raw || (JSON.parse(raw) as CacheEntry).at < limit) old.push(key);
    } catch {
      old.push(key);
    }
  }
  if (old.length) await AsyncStorage.multiRemove(old);
}

export async function clearCache(): Promise<void> {
  const keys = await cacheKeys();
  if (keys.length) await AsyncStorage.multiRemove(keys);
}
