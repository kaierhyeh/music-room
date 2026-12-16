import AsyncStorage from '@react-native-async-storage/async-storage';
import { playlistsApi, type Playlist } from '../api/playlists';
import { apiError } from '../api/error';
import { getBaseUrl } from '../storage/storage';
import { clearCache, readCache } from './cache';
import { enqueue, replay, type Op } from './outbox';
import { offlineStore } from './store';

const KEY = 'mr_outbox';
const MOVE_RETRIES = 3;

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`;

type NewOp = Op extends infer O ? (O extends Op ? Omit<O, 'id'> : never) : never;

async function persist(ops: Op[]) {
  offlineStore.set({ ops });
  await AsyncStorage.setItem(KEY, JSON.stringify(ops));
}

export async function hydrateOutbox() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) offlineStore.set({ ops: JSON.parse(raw) as Op[] });
  } catch {
    // A corrupt outbox is dropped rather than blocking start-up.
  }
}

export async function queueOp(op: NewOp) {
  await persist(enqueue(offlineStore.get().ops, { ...op, id: newId() } as Op));
  void syncNow();
}

async function sendOp(op: Op) {
  if (op.kind === 'add') {
    await playlistsApi.addTrack(op.playlistId, op.track.deezer_id);
  } else if (op.kind === 'delete') {
    await playlistsApi.deleteTrack(op.playlistId, op.trackId);
  } else {
    for (let attempt = 0; ; attempt++) {
      const { version } = await playlistsApi.get(op.playlistId);
      try {
        await playlistsApi.moveTrack(op.playlistId, op.trackId, { after_track_id: op.afterId, version });
        return;
      } catch (e) {
        const status = (e as { response?: { status?: number } })?.response?.status;
        if (status !== 409 || attempt === MOVE_RETRIES) throw e;
      }
    }
  }
}

let syncing: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  if (!syncing) syncing = runSync().finally(() => (syncing = null));
  return syncing;
}

// An op queued during a replay is not part of it: go again until the outbox is
// empty, or the server stops taking ops (they then wait for the next sync).
async function runSync() {
  while (offlineStore.get().ops.length) {
    if (!(await replayOutbox())) return;
  }
}

// One pass over the ops queued right now. False if it had to pause.
async function replayOutbox(): Promise<boolean> {
  const sent = offlineStore.get().ops;
  const { remaining, rejected } = await replay(sent, sendOp, (e) => apiError(e, 'REJECTED BY THE SERVER'));

  // Ops queued or cancelled while the replay was running must survive it.
  const now = offlineStore.get().ops;
  const sentIds = new Set(sent.map((o) => o.id));
  const nowIds = new Set(now.map((o) => o.id));
  await persist([...remaining.filter((o) => nowIds.has(o.id)), ...now.filter((o) => !sentIds.has(o.id))]);

  if (rejected.length) {
    const base = await getBaseUrl();
    for (const r of rejected) {
      r.playlistName = (await readCache<Playlist>(base, `/playlists/${r.op.playlistId}`))?.data.name;
    }
    offlineStore.set({ rejected: [...offlineStore.get().rejected, ...rejected] });
  }
  if (remaining.length < sent.length) offlineStore.refresh();
  return !remaining.length;
}

export function dismissRejected() {
  offlineStore.set({ rejected: [] });
}

export async function clearOfflineData() {
  await Promise.all([clearCache(), AsyncStorage.removeItem(KEY)]);
  offlineStore.reset();
}
