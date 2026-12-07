import { isCacheable, readCache, writeCache } from './cache';
import { offlineStore } from './store';

export class OfflineError extends Error {
  constructor() {
    super('unavailable offline');
    this.name = 'OfflineError';
  }
}

const GATEWAY_DOWN = new Set([502, 503, 504]);

// "Offline" means the MusicRoom server did not answer: no response at all, or a
// tunnel (ngrok / Cloudflare) answering that its upstream is gone.
export function isUnreachable(e: unknown): boolean {
  if (e instanceof OfflineError) return true;
  const err = e as { isAxiosError?: boolean; response?: { status?: number } } | null;
  if (!err?.isAxiosError) return false;
  if (!err.response) return true;
  return GATEWAY_DOWN.has(err.response.status ?? 0);
}

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

// Runs one API call; remembers successful GETs and serves them back when the
// server cannot be reached. Every other call fails with OfflineError then.
export async function withOfflineCache<T>(
  baseURL: string,
  method: Method,
  path: string,
  run: () => Promise<T>,
): Promise<T> {
  const cacheable = method === 'get' && isCacheable(path);
  let data: T;
  try {
    data = await run();
  } catch (e) {
    if (!isUnreachable(e)) {
      if ((e as { response?: unknown })?.response) offlineStore.markOnline();
      throw e;
    }
    offlineStore.markOffline();
    if (cacheable) {
      const hit = await readCache<T>(baseURL, path);
      if (hit) {
        offlineStore.noteStale(hit.at);
        return hit.data;
      }
    }
    throw new OfflineError();
  }
  offlineStore.markOnline();
  if (cacheable) await writeCache(baseURL, path, data);
  return data;
}
