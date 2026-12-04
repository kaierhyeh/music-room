import { enqueue, project, classify, replay, isPending, canMove, type Op } from '../outbox';
import type { PlaylistTrack } from '../../api/playlists';

const P = 'pl-1';

function track(id: string, deezer = Number(id.replace(/\D/g, '')) || 1): PlaylistTrack {
  return { id, playlist_id: P, track_deezer_id: deezer, position: 0, title: id, artist_name: 'a' };
}

const add = (id: string, deezer: number, playlistId = P): Op => ({
  id, playlistId, kind: 'add', track: { deezer_id: deezer, title: `t${deezer}`, artist_name: 'a' },
});
const del = (id: string, trackId: string): Op => ({ id, playlistId: P, kind: 'delete', trackId });
const move = (id: string, trackId: string, afterId: string | null): Op => ({
  id, playlistId: P, kind: 'move', trackId, afterId,
});

const httpError = (status: number) => ({ isAxiosError: true, response: { status } });
const networkError = { isAxiosError: true, response: undefined };

describe('project', () => {
  const server = [track('a1'), track('b2'), track('c3')];

  it('returns server tracks untouched with no pending op', () => {
    expect(project(server, [], P).map((t) => t.id)).toEqual(['a1', 'b2', 'c3']);
  });

  it('appends tracks added offline at the end, marked pending', () => {
    const view = project(server, [add('o1', 99)], P);
    expect(view.map((t) => t.title)).toEqual(['a1', 'b2', 'c3', 't99']);
    expect(view[3].pending).toBe(true);
    expect(isPending(view[3].id)).toBe(true);
  });

  it('does not show an offline add twice once the server already has it', () => {
    const view = project([...server, track('d9', 99)], [add('o1', 99)], P);
    expect(view).toHaveLength(4);
  });

  it('removes deleted tracks and reorders moved ones', () => {
    const view = project(server, [del('o1', 'b2'), move('o2', 'a1', 'c3')], P);
    expect(view.map((t) => t.id)).toEqual(['c3', 'a1']);
  });

  it('moves to the top when there is no anchor', () => {
    expect(project(server, [move('o1', 'c3', null)], P).map((t) => t.id)).toEqual(['c3', 'a1', 'b2']);
  });

  it('ignores ops of other playlists', () => {
    expect(project(server, [add('o1', 99, 'other')], P)).toHaveLength(3);
  });
});

describe('enqueue', () => {
  it('appends ops in order', () => {
    expect(enqueue([add('o1', 9)], del('o2', 'a1')).map((o) => o.id)).toEqual(['o1', 'o2']);
  });

  it('deleting a track added offline cancels the add instead of queueing a delete', () => {
    const ops = enqueue([add('o1', 9), add('o2', 8)], del('o3', 'pending:o1'));
    expect(ops.map((o) => o.id)).toEqual(['o2']);
  });
});

describe('canMove', () => {
  it('refuses to move a pending track or to drop a track right after one', () => {
    expect(canMove('pending:o1', null)).toBe(false);
    expect(canMove('a1', 'pending:o1')).toBe(false);
    expect(canMove('a1', 'b2')).toBe(true);
    expect(canMove('a1', null)).toBe(true);
  });
});

describe('classify', () => {
  it.each([
    ['add', 409, 'done'],
    ['delete', 404, 'done'],
    ['move', 409, 'reject'],
    ['move', 404, 'reject'],
    ['move', 400, 'reject'],
    ['add', 402, 'reject'],
    ['delete', 403, 'reject'],
    ['add', 404, 'reject'],
    ['move', 500, 'pause'],
    ['add', 503, 'pause'],
  ] as const)('%s answered %i → %s', (kind, status, verdict) => {
    const op = kind === 'add' ? add('o', 1) : kind === 'delete' ? del('o', 'a1') : move('o', 'a1', null);
    expect(classify(op, httpError(status))).toBe(verdict);
  });

  it('pauses when the server does not answer', () => {
    expect(classify(add('o', 1), networkError)).toBe('pause');
  });
});

describe('replay', () => {
  it('sends ops in order and empties the queue', async () => {
    const sent: string[] = [];
    const res = await replay([add('o1', 1), del('o2', 'a1')], async (op) => { sent.push(op.id); });
    expect(sent).toEqual(['o1', 'o2']);
    expect(res).toEqual({ remaining: [], rejected: [] });
  });

  it('reports a rejected op and goes on with the next ones', async () => {
    const sent: string[] = [];
    const res = await replay(
      [move('o1', 'a1', null), add('o2', 1)],
      async (op) => {
        sent.push(op.id);
        if (op.id === 'o1') throw httpError(404);
      },
      () => 'gone',
    );
    expect(sent).toEqual(['o1', 'o2']);
    expect(res.remaining).toEqual([]);
    expect(res.rejected).toEqual([{ op: move('o1', 'a1', null), reason: 'gone' }]);
  });

  it('treats "already done" answers as success', async () => {
    const res = await replay([add('o1', 1), del('o2', 'a1')], async (op) => {
      throw httpError(op.kind === 'add' ? 409 : 404);
    });
    expect(res).toEqual({ remaining: [], rejected: [] });
  });

  it('stops at the first op the server could not take and keeps the rest', async () => {
    const ops = [add('o1', 1), add('o2', 2), add('o3', 3)];
    const res = await replay(ops, async (op) => {
      if (op.id === 'o2') throw networkError;
    });
    expect(res.remaining.map((o) => o.id)).toEqual(['o2', 'o3']);
    expect(res.rejected).toEqual([]);
  });
});
