import AsyncStorage from '@react-native-async-storage/async-storage';
import { withOfflineCache, OfflineError } from '../fallback';
import { offlineStore } from '../store';
import { clearCache, purgeOlderThan } from '../cache';

const BASE = 'http://api.test';

function networkError() {
  return Object.assign(new Error('Network Error'), { isAxiosError: true, response: undefined });
}

function httpError(status: number) {
  return Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  offlineStore.reset();
});

describe('withOfflineCache', () => {
  it('serves the last successful GET when the server does not answer', async () => {
    await withOfflineCache(BASE, 'get', '/playlists/1', async () => ({ name: 'live' }));

    const data = await withOfflineCache(BASE, 'get', '/playlists/1', async () => {
      throw networkError();
    });

    expect(data).toEqual({ name: 'live' });
    expect(offlineStore.get().offline).toBe(true);
    expect(offlineStore.get().staleSince).toEqual(expect.any(Number));
  });

  it('treats a 502/503/504 from a tunnel as unreachable', async () => {
    await withOfflineCache(BASE, 'get', '/users/me', async () => ({ id: 'u' }));
    const data = await withOfflineCache(BASE, 'get', '/users/me', async () => {
      throw httpError(502);
    });
    expect(data).toEqual({ id: 'u' });
  });

  it('throws OfflineError for a mutation while unreachable', async () => {
    await expect(
      withOfflineCache(BASE, 'post', '/events/1/vote', async () => {
        throw networkError();
      }),
    ).rejects.toBeInstanceOf(OfflineError);
    expect(offlineStore.get().offline).toBe(true);
  });

  it('throws OfflineError for a GET that was never cached', async () => {
    await expect(
      withOfflineCache(BASE, 'get', '/friends', async () => {
        throw networkError();
      }),
    ).rejects.toBeInstanceOf(OfflineError);
  });

  it('never caches excluded paths', async () => {
    await withOfflineCache(BASE, 'get', '/events/nearby?lat=1&lng=2', async () => [{ id: 'e' }]);
    await expect(
      withOfflineCache(BASE, 'get', '/events/nearby?lat=1&lng=2', async () => {
        throw networkError();
      }),
    ).rejects.toBeInstanceOf(OfflineError);
  });

  it('rethrows a real server answer instead of serving the cache', async () => {
    await withOfflineCache(BASE, 'get', '/playlists/1', async () => ({ name: 'live' }));
    const err = httpError(404);
    await expect(
      withOfflineCache(BASE, 'get', '/playlists/1', async () => {
        throw err;
      }),
    ).rejects.toBe(err);
    expect(offlineStore.get().offline).toBe(false);
  });

  it('goes back online and forgets the stale age once the server answers', async () => {
    await withOfflineCache(BASE, 'get', '/users/me', async () => ({ id: 'u' }));
    await withOfflineCache(BASE, 'get', '/users/me', async () => {
      throw networkError();
    });
    await withOfflineCache(BASE, 'get', '/users/me', async () => ({ id: 'u' }));
    expect(offlineStore.get().offline).toBe(false);
    expect(offlineStore.get().staleSince).toBeNull();
  });

  it('keeps entries of different servers apart', async () => {
    await withOfflineCache(BASE, 'get', '/users/me', async () => ({ id: 'a' }));
    await expect(
      withOfflineCache('http://other.test', 'get', '/users/me', async () => {
        throw networkError();
      }),
    ).rejects.toBeInstanceOf(OfflineError);
  });
});

describe('cache housekeeping', () => {
  it('purges entries older than the limit and keeps the fresh ones', async () => {
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now - 8 * 24 * 3600_000);
    await withOfflineCache(BASE, 'get', '/old', async () => 1);
    jest.spyOn(Date, 'now').mockReturnValue(now);
    await withOfflineCache(BASE, 'get', '/fresh', async () => 2);

    await purgeOlderThan(7 * 24 * 3600_000);

    await expect(withOfflineCache(BASE, 'get', '/old', async () => { throw networkError(); }))
      .rejects.toBeInstanceOf(OfflineError);
    await expect(withOfflineCache(BASE, 'get', '/fresh', async () => { throw networkError(); }))
      .resolves.toBe(2);
    jest.restoreAllMocks();
  });

  it('clearCache removes cached responses but not other app keys', async () => {
    await AsyncStorage.setItem('mr_base_url', BASE);
    await withOfflineCache(BASE, 'get', '/users/me', async () => ({ id: 'u' }));
    await clearCache();
    expect(await AsyncStorage.getItem('mr_base_url')).toBe(BASE);
    await expect(withOfflineCache(BASE, 'get', '/users/me', async () => { throw networkError(); }))
      .rejects.toBeInstanceOf(OfflineError);
  });
});
