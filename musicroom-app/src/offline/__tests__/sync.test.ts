import AsyncStorage from '@react-native-async-storage/async-storage';
import { playlistsApi } from '../../api/playlists';
import { offlineStore } from '../store';
import { queueOp, syncNow, hydrateOutbox, clearOfflineData } from '../sync';

jest.mock('../../api/playlists', () => ({
  playlistsApi: { addTrack: jest.fn(), deleteTrack: jest.fn(), moveTrack: jest.fn(), get: jest.fn() },
}));
jest.mock('../../api/error', () => ({ apiError: () => 'REASON' }));
jest.mock('../../storage/storage', () => ({ getBaseUrl: async () => 'http://api.test' }));

const api = playlistsApi as jest.Mocked<typeof playlistsApi>;
const networkError = { isAxiosError: true, response: undefined };
const conflict = { isAxiosError: true, response: { status: 409 } };

beforeEach(async () => {
  Object.values(api).forEach((m) => (m as jest.Mock).mockReset());
  await AsyncStorage.clear();
  offlineStore.reset();
  api.get.mockResolvedValue({ version: 7 } as never);
});

it('persists queued ops so they survive a restart', async () => {
  api.deleteTrack.mockRejectedValue(networkError);
  await queueOp({ playlistId: 'p', kind: 'delete', trackId: 't1' });
  await syncNow();

  offlineStore.reset();
  await hydrateOutbox();
  expect(offlineStore.get().ops).toEqual([expect.objectContaining({ kind: 'delete', trackId: 't1' })]);
});

it('retries a move on a version conflict with a fresh version', async () => {
  api.get.mockResolvedValueOnce({ version: 1 } as never).mockResolvedValueOnce({ version: 2 } as never);
  api.moveTrack.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ version: 3 });

  await queueOp({ playlistId: 'p', kind: 'move', trackId: 't1', afterId: null });
  await syncNow();

  expect(api.moveTrack).toHaveBeenLastCalledWith('p', 't1', { after_track_id: null, version: 2 });
  expect(offlineStore.get().ops).toEqual([]);
  expect(offlineStore.get().rejected).toEqual([]);
});

it('rejects a move that keeps conflicting and tells the user', async () => {
  api.moveTrack.mockRejectedValue(conflict);
  await queueOp({ playlistId: 'p', kind: 'move', trackId: 't1', afterId: null });
  await syncNow();

  expect(api.moveTrack).toHaveBeenCalledTimes(4);
  expect(offlineStore.get().ops).toEqual([]);
  expect(offlineStore.get().rejected).toEqual([expect.objectContaining({ reason: 'REASON' })]);
});

it('keeps ops queued while a sync is running', async () => {
  let release!: () => void;
  api.addTrack.mockImplementationOnce(() => new Promise((r) => { release = () => r({ version: 1 }); }));
  api.addTrack.mockResolvedValue({ version: 2 });

  await queueOp({ playlistId: 'p', kind: 'add', track: { deezer_id: 1, title: 'a', artist_name: 'x' } });
  api.deleteTrack.mockRejectedValue(networkError);
  await queueOp({ playlistId: 'p', kind: 'delete', trackId: 't9' });
  release();
  await syncNow();
  await syncNow();

  expect(offlineStore.get().ops).toEqual([expect.objectContaining({ kind: 'delete', trackId: 't9' })]);
});

it('also sends an op queued while another one is being sent', async () => {
  let release!: () => void;
  api.deleteTrack.mockImplementationOnce(() => new Promise((r) => { release = () => r({ message: 'ok' }); }));
  api.deleteTrack.mockResolvedValue({ message: 'ok' });

  await queueOp({ playlistId: 'p', kind: 'delete', trackId: 't1' });
  await queueOp({ playlistId: 'p', kind: 'delete', trackId: 't2' });
  release();
  await syncNow();

  expect(api.deleteTrack.mock.calls).toEqual([['p', 't1'], ['p', 't2']]);
  expect(offlineStore.get().ops).toEqual([]);
});

it('clearOfflineData forgets the outbox', async () => {
  api.deleteTrack.mockRejectedValue(networkError);
  await queueOp({ playlistId: 'p', kind: 'delete', trackId: 't1' });
  await syncNow();
  await clearOfflineData();
  await hydrateOutbox();
  expect(offlineStore.get().ops).toEqual([]);
});
