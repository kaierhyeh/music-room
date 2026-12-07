import type { Op, Rejected } from './outbox';

// Offline state shared by the API client (plain module) and React (useOffline).
export type OfflineState = {
  offline: boolean;
  // Fetch time of the oldest cached response served since going offline.
  staleSince: number | null;
  ops: Op[];
  rejected: Rejected[];
  // Bumped when the app comes back online and after each sync, so the screen
  // on display can reload fresh data.
  refreshTick: number;
};

const initial = (): OfflineState => ({
  offline: false,
  staleSince: null,
  ops: [],
  rejected: [],
  refreshTick: 0,
});

let state = initial();
const listeners = new Set<() => void>();

function set(patch: Partial<OfflineState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const offlineStore = {
  get: () => state,
  set,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  markOffline() {
    if (!state.offline) set({ offline: true });
  },
  markOnline() {
    if (state.offline) set({ offline: false, staleSince: null, refreshTick: state.refreshTick + 1 });
  },
  noteStale(fetchedAt: number) {
    if (state.staleSince === null || fetchedAt < state.staleSince) set({ staleSince: fetchedAt });
  },
  refresh() {
    set({ refreshTick: state.refreshTick + 1 });
  },
  reset() {
    state = initial();
    listeners.forEach((l) => l());
  },
};
