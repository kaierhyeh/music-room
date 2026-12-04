# ADR 0001 — Offline Mode (bonus VI.4) is client-only

- **Status:** accepted (2026-12-04)
- **Scope:** `musicroom-app/` only. The backend is unchanged.

## Context

Subject VI.4 asks that the app stays usable without mobile service, that the
offline experience may differ from the online one, and that a synchronisation
is planned, handling **conflicts / concurrency** and **obsolete data**.

Every HTTP call of the app already goes through one function, `api()` in
`src/api/client.ts`. Playlists already carry a `version` and the server answers
`409` on a stale `moveTrack`. Both give us a seam to add offline support without
reshaping the architecture.

## Decisions

1. **Read cache in `api()`.** Every successful `GET` is stored in AsyncStorage
   (key: base URL + path, with the fetch time). When a request gets no answer
   (no response, or `502/503/504`), a cached `GET` is served instead. Excluded:
   `/events/nearby` (position-dependent), `/ws-tickets`, `/auth/*`, `/health`.
   Screens are unchanged.
2. **Offline detection without NetInfo.** "Offline" means *the server* does not
   answer (a phone can be on Wi-Fi while the ngrok/Cloudflare tunnel is down).
   While offline the app pings `GET /health` every 10 s.
3. **Offline writes are limited to playlist tracks:** `addTrack`,
   `deleteTrack`, `moveTrack`. They go to a persisted **outbox**. Votes,
   invitations, subscription, friends, profile and sign-up stay online-only:
   `api()` throws `OfflineError`, shown as "UNAVAILABLE OFFLINE".
4. **The server wins, but we replay intent rather than gestures.** On replay:

   | Op | Answer | Outcome |
   |---|---|---|
   | add | `409` already in playlist | done |
   | delete | `404` | done |
   | move | `409` | reload version, retry (3 times), then rejected |
   | move | `404` / `400` | rejected |
   | any | `402` / `403` | rejected (rights changed meanwhile) |
   | any | no answer / `5xx` | paused, retried later |

5. **Tracks added offline have no server id.** They show at the end of the
   list marked "pending". Deleting one cancels the queued add. They cannot be
   moved, and nothing can be moved right after one, until synced.
6. **Replay is sequential, FIFO, across playlists.** A rejected op does not
   block the next ones; a paused op stops the run.
7. **The outbox is persisted** and the playlist screen shows
   *cached tracks + pending ops projected on top*, so changes survive
   navigation and app restarts.
8. **Rejected ops are reported** in a banner the user has to dismiss.
9. **Obsolete data:** the offline banner shows the age of the data on screen;
   cache entries older than 7 days are purged at start-up; the cache and the
   outbox are cleared on logout, after a confirmation if ops are still pending.
10. **Start-up offline keeps the session.** Tokens are cleared only when the
    server really refuses them (`401` after a failed refresh), never because the
    network is down.
11. **Tests:** `jest-expo` is added to the app to unit-test the cache and the
    outbox logic.

## Consequences

- No backend change, no new runtime dependency.
- Audio previews (Deezer URLs) do not work offline.
- A track can only be found offline through a search already made online
  (search results are cached like any `GET`).
