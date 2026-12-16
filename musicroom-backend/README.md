# MusicRoom — Backend

REST + WebSocket API in Go 1.25 (Echo v4, `sqlc`, PostgreSQL 16, Gorilla WebSocket).

## Quick start

```bash
cp .env.example .env          # set JWT_SECRET (and optional GOOGLE_* / NGROK_*)
make up                       # postgres (:5432), app (:8080), mailhog (:8025), adminer (:8090)
make seed                     # load demo dataset (alice@musicroom.local / Password123!)
```

Check health:

```bash
curl http://localhost:8080/health
# {"status":"ok"}
```

- **Swagger UI**: http://localhost:8080/swagger/index.html
- **MailHog**: http://localhost:8025
- **Adminer**: http://localhost:8090
- **Load Benchmarks**: [`docs/BENCHMARK.md`](./docs/BENCHMARK.md)

## Make targets

| Command | Description |
| :--- | :--- |
| `make up` / `make docker-up` | Build and start full Docker stack |
| `make down` / `make docker-down` | Stop containers (preserves `pgdata` volume) |
| `make clean` | Stop containers, remove orphans, delete `bin/` |
| `make fclean` | Full reset: wipe containers, `pgdata` volume, local image, and `bin/` |
| `make re` | Run `fclean` followed by `up` |
| `make seed` | Load demo users, events, playlists, and tracks |
| `make run` | Run server locally without Docker (requires `.env`) |
| `make migrate-up` / `make migrate-down` | Apply or roll back PostgreSQL migrations |
| `make test` | Run Go unit tests (`go test ./...`) |
| `make test-integration` | Run DB integration tests against a throwaway DB |
| `make e2e` | Run end-to-end suite against the running stack |
| `make benchmark` | Run `k6` load benchmarks |
| `make sqlc` | Regenerate type-safe Go queries from `queries/*.sql` |
| `make swagger` | Regenerate OpenAPI docs in `docs/` |
| `make tools` | Install `sqlc`, `migrate`, `swag`, and `k6` |
