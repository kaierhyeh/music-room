import type { PlaylistTrack } from '../api/playlists';
import { isUnreachable } from './fallback';

// Playlist track edits made while the server is unreachable, replayed in order
// once it answers again. See docs/adr/0001-offline-mode-client-only.md.

export type PendingTrack = {
  deezer_id: number;
  title: string;
  artist_name: string;
  preview_url?: string;
  cover_url?: string;
};

type Base = { id: string; playlistId: string };
export type Op =
  | (Base & { kind: 'add'; track: PendingTrack })
  | (Base & { kind: 'delete'; trackId: string })
  | (Base & { kind: 'move'; trackId: string; afterId: string | null });

export type Rejected = { op: Op; reason: string; playlistName?: string };

export type ViewTrack = PlaylistTrack & { pending?: boolean };

const PENDING = 'pending:';

export const isPending = (trackId: string | null) => !!trackId && trackId.startsWith(PENDING);

// A track added offline has no server id yet: it cannot be moved, and nothing
// can be placed right after it, until it is synced.
export const canMove = (trackId: string, afterId: string | null) => !isPending(trackId) && !isPending(afterId);

export function enqueue(ops: Op[], op: Op): Op[] {
  if (op.kind === 'delete' && isPending(op.trackId)) {
    const addId = op.trackId.slice(PENDING.length);
    return ops.filter((o) => o.id !== addId);
  }
  return [...ops, op];
}

// Server tracks with this playlist's pending ops applied on top.
export function project(tracks: PlaylistTrack[], ops: Op[], playlistId: string): ViewTrack[] {
  let view: ViewTrack[] = [...tracks];
  for (const op of ops) {
    if (op.playlistId !== playlistId) continue;
    if (op.kind === 'add') {
      if (view.some((t) => t.track_deezer_id === op.track.deezer_id)) continue;
      view.push({
        id: PENDING + op.id,
        playlist_id: playlistId,
        track_deezer_id: op.track.deezer_id,
        position: view.length,
        title: op.track.title,
        artist_name: op.track.artist_name,
        preview_url: op.track.preview_url,
        cover_url: op.track.cover_url,
        pending: true,
      });
    } else if (op.kind === 'delete') {
      view = view.filter((t) => t.id !== op.trackId);
    } else {
      const from = view.findIndex((t) => t.id === op.trackId);
      if (from < 0) continue;
      const [moved] = view.splice(from, 1);
      const anchor = op.afterId === null ? -1 : view.findIndex((t) => t.id === op.afterId);
      if (op.afterId !== null && anchor < 0) {
        view.splice(from, 0, moved);
        continue;
      }
      view.splice(anchor + 1, 0, moved);
    }
  }
  return view;
}

export type Verdict = 'done' | 'reject' | 'pause';

// The server wins, but we replay intent: an answer saying the wanted state is
// already there counts as success.
export function classify(op: Op, e: unknown): Verdict {
  if (isUnreachable(e)) return 'pause';
  const status = (e as { response?: { status?: number } })?.response?.status ?? 0;
  if (status >= 500) return 'pause';
  if (op.kind === 'add' && status === 409) return 'done';
  if (op.kind === 'delete' && status === 404) return 'done';
  return 'reject';
}

export async function replay(
  ops: Op[],
  send: (op: Op) => Promise<void>,
  describe: (e: unknown) => string = (e) => String(e),
): Promise<{ remaining: Op[]; rejected: Rejected[] }> {
  const rejected: Rejected[] = [];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    try {
      await send(op);
    } catch (e) {
      const verdict = classify(op, e);
      if (verdict === 'pause') return { remaining: ops.slice(i), rejected };
      if (verdict === 'reject') rejected.push({ op, reason: describe(e) });
    }
  }
  return { remaining: [], rejected };
}
