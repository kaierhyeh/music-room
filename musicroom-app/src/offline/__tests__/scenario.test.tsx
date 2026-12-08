// Bonus VI.4 — offline mode from end to end. Only the network is faked: an
// in-memory server plugged under axios, that can be unplugged. The API client,
// the cache, the outbox, the sync, the ping and the banner are the real ones.
import React, { act } from 'react';
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { eventsApi } from '../../api/events';
import { apiError } from '../../api/error';
import { playlistsApi } from '../../api/playlists';
import { OfflineProvider } from '../OfflineContext';
import OfflineBanner from '../OfflineBanner';
import { project } from '../outbox';
import { offlineStore } from '../store';
import { hydrateOutbox, queueOp } from '../sync';
import { elapse, render } from '../../../test-utils/render';

jest.mock('../../storage/storage', () => ({
  getBaseUrl: async () => 'http://api.test',
  getTokens: async () => null,
  setTokens: async () => {},
  clearTokens: async () => {},
}));

const PING_EVERY_MS = 10_000;
const P = 'p1';

const song = (id: string, deezer: number, title: string) => ({
  id,
  playlist_id: P,
  track_deezer_id: deezer,
  position: 0,
  title,
  artist_name: 'artist',
});

const server = {
  up: true,
  canEdit: true,
  version: 1,
  tracks: [] as ReturnType<typeof song>[],
  votes: 0,
  titles: () => server.tracks.map((t) => t.title),

  reset() {
    server.up = true;
    server.canEdit = true;
    server.version = 1;
    server.votes = 0;
    server.tracks = [song('a', 1, 'Alpha'), song('b', 2, 'Bravo'), song('c', 3, 'Charlie')];
  },

  handle(method: string, url: string, body: any): [number, unknown] {
    if (url === '/health') return [200, { status: 'ok' }];
    if (url === '/events/e1/tracks/t1/vote') {
      server.votes++;
      return [200, { message: 'ok' }];
    }
    if (method === 'get' && url === `/playlists/${P}`) {
      return [200, { id: P, name: 'Road trip', version: server.version, tracks: server.tracks }];
    }
    if (!server.canEdit) return [403, { message: 'access denied' }];
    if (method === 'post' && url === `/playlists/${P}/tracks`) {
      if (server.tracks.some((t) => t.track_deezer_id === body.deezer_id)) {
        return [409, { message: 'this track is already in the playlist' }];
      }
      server.tracks.push(song(`s${body.deezer_id}`, body.deezer_id, `Track ${body.deezer_id}`));
      return [200, { version: ++server.version }];
    }
    const id = url.split('/').pop();
    const from = server.tracks.findIndex((t) => t.id === id);
    if (from < 0) return [404, { message: 'track not found in playlist' }];
    if (method === 'delete') {
      server.tracks.splice(from, 1);
      server.version++;
      return [200, { message: 'removed' }];
    }
    if (body.version !== server.version) return [409, { message: 'version conflict' }];
    const [moved] = server.tracks.splice(from, 1);
    server.tracks.splice(server.tracks.findIndex((t) => t.id === body.after_track_id) + 1, 0, moved);
    return [200, { version: ++server.version }];
  },
};

axios.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
  if (!server.up) throw new AxiosError('Network Error', 'ERR_NETWORK', config, {});
  const url = config.url!.replace('http://api.test', '');
  const [status, data] = server.handle(config.method!, url, config.data && JSON.parse(config.data));
  const response = {
    status,
    statusText: String(status),
    data: JSON.parse(JSON.stringify(data)),
    headers: { 'content-type': 'application/json' },
    config,
    request: {},
  };
  if (status >= 400) throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_REQUEST', config, {}, response);
  return response;
};

// Like a tap on a screen: do it, then let the app react.
async function user<T>(action: () => Promise<T>): Promise<T> {
  let result!: T;
  await act(async () => {
    result = await action();
  });
  await elapse();
  return result;
}

// What the playlist screen lists: server (or cached) tracks plus pending edits.
const shownTitles = () =>
  user(async () =>
    project(await playlistsApi.tracks(P), offlineStore.get().ops, P).map((t) =>
      t.pending ? `${t.title} (pending)` : t.title,
    ),
  );

const edit = (op: Parameters<typeof queueOp>[0]) => user(() => queueOp(op));
const addSong = (deezer_id: number) =>
  edit({ playlistId: P, kind: 'add', track: { deezer_id, title: `Track ${deezer_id}`, artist_name: 'artist' } });
const removeSong = (trackId: string) => edit({ playlistId: P, kind: 'delete', trackId });
const moveSong = (trackId: string, afterId: string | null) =>
  edit({ playlistId: P, kind: 'move', trackId, afterId });

let screen: Awaited<ReturnType<typeof render>>;
const startApp = async () => {
  screen = await render(
    <OfflineProvider>
      <OfflineBanner />
    </OfflineProvider>,
  );
};

// The phone keeps only what is in storage when the app is killed.
const killApp = async () => {
  await screen.unmount();
  offlineStore.reset();
};

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  offlineStore.reset();
  server.reset();
});

afterEach(async () => {
  await screen.unmount();
  jest.useRealTimers();
});

it('stays usable without network, then syncs by itself when the server is back', async () => {
  await startApp();
  expect(await shownTitles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  expect(screen.text()).toBe('');

  server.up = false;

  // Reading still works, from the cache, and the user is told.
  expect(await shownTitles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  expect(screen.text()).toContain('// OFFLINE — DATA FROM ');

  // Playlist edits are queued and visible at once.
  await addSong(4);
  await removeSong('b');
  await moveSong('c', null);
  expect(await shownTitles()).toEqual(['Charlie', 'Alpha', 'Track 4 (pending)']);
  expect(screen.text()).toContain('3 CHANGES WAITING TO SYNC');
  expect(server.titles()).toEqual(['Alpha', 'Bravo', 'Charlie']);

  // Anything else is refused with a clear message instead of failing silently.
  const refused = await user(() => eventsApi.vote('e1', 't1').then(String, (e) => apiError(e, 'FAILED')));
  expect(refused).toBe('CANNOT REACH THE SERVER. THIS IS UNAVAILABLE OFFLINE.');

  // The edits survive the app being closed while still offline.
  await killApp();
  await startApp();
  expect(await shownTitles()).toEqual(['Charlie', 'Alpha', 'Track 4 (pending)']);
  expect(screen.text()).toContain('3 CHANGES WAITING TO SYNC');

  // Network back: no user action, the ping notices it and the outbox is replayed.
  server.up = true;
  await elapse(PING_EVERY_MS);

  expect(server.titles()).toEqual(['Charlie', 'Alpha', 'Track 4']);
  expect(server.votes).toBe(0); // a refused action is never sent later
  expect(offlineStore.get()).toMatchObject({ offline: false, ops: [], rejected: [] });
  expect(screen.text()).toBe('');
  expect(await shownTitles()).toEqual(['Charlie', 'Alpha', 'Track 4']);
});

it('resolves conflicts with edits made by others while offline', async () => {
  await startApp();
  await shownTitles();
  server.up = false;

  await addSong(4);
  await removeSong('a');
  await moveSong('b', 'c');
  await moveSong('c', null);

  // Meanwhile a friend adds the same song, removes Alpha and Bravo, adds Delta.
  server.tracks = [song('d', 9, 'Delta'), song('c', 3, 'Charlie'), song('s4', 4, 'Track 4')];
  server.version = 12;

  server.up = true;
  await elapse(PING_EVERY_MS);

  // Already-added and already-removed count as done, the last move applies on
  // the new version, and only the move of a vanished track is reported.
  expect(server.titles()).toEqual(['Charlie', 'Delta', 'Track 4']);
  expect(offlineStore.get().ops).toEqual([]);
  expect(offlineStore.get().rejected).toHaveLength(1);
  expect(screen.text()).toContain('! 1 OFFLINE CHANGE REJECTED');
  expect(screen.text()).toContain('- ROAD TRIP: MOVE A TRACK — THIS TRACK IS NO LONGER IN THE PLAYLIST.');

  await screen.press('[ OK ]');
  expect(screen.text()).toBe('');
});

it('drops the edits and says so when the right to edit was removed meanwhile', async () => {
  await startApp();
  await shownTitles();
  server.up = false;

  await addSong(4);
  await removeSong('a');
  server.canEdit = false;

  server.up = true;
  await elapse(PING_EVERY_MS);

  expect(server.titles()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  expect(offlineStore.get().ops).toEqual([]);
  expect(screen.text()).toContain('! 2 OFFLINE CHANGES REJECTED');
  expect(screen.text()).toContain('ADD "Track 4" — YOU DO NOT HAVE ACCESS TO THIS.');
});

it('sends the edits left from a previous session as soon as the app starts', async () => {
  server.up = false;
  await addSong(4);
  offlineStore.reset();
  server.up = true;

  await startApp();

  expect(server.titles()).toEqual(['Alpha', 'Bravo', 'Charlie', 'Track 4']);
  await hydrateOutbox();
  expect(offlineStore.get().ops).toEqual([]);
});
