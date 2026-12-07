import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import axios from 'axios';
import { getBaseUrl } from '../storage/storage';
import { purgeOlderThan } from './cache';
import { hydrateOutbox, syncNow } from './sync';
import { offlineStore, type OfflineState } from './store';

const PING_EVERY_MS = 10_000;
const CACHE_MAX_AGE_MS = 7 * 24 * 3600_000;

export function useOffline(): OfflineState {
  return useSyncExternalStore(offlineStore.subscribe, offlineStore.get, offlineStore.get);
}

// Calls `reload` each time the app comes back online or finishes a sync.
export function useOnRefresh(reload: () => void) {
  const { refreshTick } = useOffline();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reload();
  }, [refreshTick]);
}

async function serverAnswers(): Promise<boolean> {
  try {
    const base = (await getBaseUrl()).replace(/\/+$/, '');
    await axios.get(`${base}/health`, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const { offline } = useOffline();

  useEffect(() => {
    purgeOlderThan(CACHE_MAX_AGE_MS).catch(() => {});
    hydrateOutbox().then(syncNow);
  }, []);

  // Back online (any request answered, or the ping below): flush the outbox.
  useEffect(() => {
    if (offline) {
      const timer = setInterval(async () => {
        if (await serverAnswers()) offlineStore.markOnline();
      }, PING_EVERY_MS);
      return () => clearInterval(timer);
    }
    syncNow();
  }, [offline]);

  return <>{children}</>;
}
