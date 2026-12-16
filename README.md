<p align="right">
  <a href="#musicroom-en">
    <img src="https://img.shields.io/badge/English-sienna?style=for-the-badge" alt="English" />
  </a>
</p>

# MusicRoom <a id="musicroom-zh"></a>

多人即時協作音樂平台：即時投票點歌（**Music Track Vote**）、多人即時協作歌單（**Music Playlist Editor**）、好友與四層隱私系統、Google OAuth 2.0（PKCE）、Free / Premium 訂閱分級、模擬 IoT 鄰近推播與純前端離線同步模式。

| 目錄 | 技術棧 |
| :--- | :--- |
| [`musicroom-backend/`](./musicroom-backend) | Go 1.25 + Echo v4 + PostgreSQL 16（`sqlc`、`golang-migrate`）+ Gorilla WebSocket |
| [`musicroom-app/`](./musicroom-app) | React Native / Expo **SDK 58** + TypeScript（Android、iOS、響應式 Web） |

---

## 快速開始（Quick Start）

### 1. 設定環境變數（`musicroom-backend/.env`）

```bash
cd musicroom-backend
cp .env.example .env
```

啟動前請編輯 `musicroom-backend/.env`：

```dotenv
# 簽發 JWT Access Token 用（可用 openssl rand -hex 32 產生）
JWT_SECRET=<your-strong-random-jwt-secret>

# Google OAuth 登入與帳號綁定（Google Cloud Console -> Web OAuth Client）
GOOGLE_CLIENT_ID=<your-google-oauth-web-client-id>
GOOGLE_CLIENT_SECRET=<your-google-oauth-client-secret>
# 手機測試請填 ngrok 網域；純本機 Web 測試可用 http://localhost:8080/auth/google/callback
GOOGLE_REDIRECT_URL=https://<your-ngrok-domain>/auth/google/callback

# 透過 start-ngrok.sh 將本機 API 以 HTTPS 暴露給實機手機測試
NGROK_AUTHTOKEN=<your-ngrok-authtoken>
NGROK_DOMAIN=<your-static-ngrok-domain, e.g. your-domain.ngrok-free.dev>
```

> **Google Cloud Console 設定提醒：**
> 1. 在 OAuth 2.0 Web Client 的 **Authorized redirect URIs** 加入 `https://<your-ngrok-domain>/auth/google/callback`（本機 Web 測試另加 `http://localhost:8080/auth/google/callback`）。
> 2. 若 OAuth 同意畫面為 **Testing** 模式，請在 **Test users** 加入測試用 Gmail 帳號。
>
> **純本機 / E2E 模式：** 若不需 Google 登入或手機連線，可將 `GOOGLE_*` 與 `NGROK_*` 留空（Google 路由依設計回傳 `503`，`make e2e` 會自動跳過 Google 檢查）。`.env` 與 `.env.smtp` 皆已由 `.gitignore` 忽略，請勿提交。

---

### 2. 啟動後端並匯入示範資料

**終端機 1（後端 API + PostgreSQL + MailHog + Adminer）：**
```bash
cd musicroom-backend
make up           # 等同 make docker-up
```

確認健康檢查通過（`curl http://localhost:8080/health` 回傳 `{"status":"ok"}`）後，於另一終端機匯入示範資料（內含 `alice@musicroom.local` 等測試帳號）：

```bash
cd musicroom-backend
make seed
```

---

### 3. 啟動前端（手機或本機 Web）

#### 方式 A — 實機手機透過 Expo Go（Android / iOS）

**終端機 2（後端 HTTPS 通道）：**
```bash
cd musicroom-backend
./scripts/start-ngrok.sh
```

**終端機 3（Expo Metro + Cloudflare 通道）：**
```bash
cd musicroom-app
npm install
./scripts/start-cf-tunnel.sh
```

手機端操作：
1. 從 Google Play（Android）或 App Store（iOS）安裝 **Expo Go**。
   - **Android**：開啟 **Expo Go**，點擊 **`Scan QR code`** 掃描終端機 3 的 QR Code。
   - **iOS**：直接使用內建 **相機** 掃描終端機 3 的 QR Code 並以 Expo Go 開啟。
   - 若要測試地理圍欄投票（`time_and_location`）或鄰近推播，請允許 **定位（Location）** 權限。
2. `start-cf-tunnel.sh` 會自動讀取 `musicroom-backend/.env` 的 `NGROK_DOMAIN`，也可隨時在登入頁透過 **`CONFIGURE SERVER URL`** 手動指定 API 位址。
3. 登入方式：
   - **示範帳號**（執行 `make seed` 後）：`alice@musicroom.local` / `Password123!`
   - **Google OAuth**：點擊 **`SIGN IN WITH GOOGLE`**（ngrok 免費版若出現過場頁請點 **Visit Site**）
   - **註冊新帳號**：點擊 **`REGISTER NEW ACCOUNT`**，接著開啟 MailHog（http://localhost:8025）點擊驗證信中的啟用連結完成啟用。

#### 方式 B — 本機響應式網頁版（Web）

```bash
cd musicroom-app
npm install
npm run web        # 啟動 Metro Web 於 http://localhost:8081（已列入 CORS_ORIGINS）
```

---

## 關閉與重置（Cleanup & Reset）

先於 ngrok 與 Expo/Cloudflare 終端機按 `Ctrl+C`，接著可直接於**專案根目錄**執行統一指令（會同步調度後端 `musicroom-backend/Makefile` 與前端 `musicroom-app/`）：

```bash
make help    # 列出所有根目錄快捷指令（up / down / seed / web / test / clean / fclean / re）
make down    # 停止後端容器（保留資料庫資料；等同 make docker-down）
make clean   # 停止容器、清除後端 bin/ 與前端快取（.expo/、dist/、web-build/）
make fclean  # 完整重置：清除容器、資料庫 Volume（pgdata）、本機映像檔、前端 node_modules/ 與 .tools/（保留 .env）
make re      # 依序執行 fclean 與 up 重新建置啟動
```

> 若只想單獨清理後端而不刪前端 `node_modules/`，可改在 `musicroom-backend/` 執行 `make clean` 或 `make fclean`。

---

## 本機服務清單

| 服務 | 位址 | 帳號 / 說明 |
| :--- | :--- | :--- |
| API | http://localhost:8080 | 健康檢查：`/health` |
| Swagger UI | http://localhost:8080/swagger/index.html | 自動產生的 OpenAPI 2.0 介面文件 |
| Adminer | http://localhost:8090 | Server `postgres`，帳號／密碼／DB 均為 `musicroom` |
| MailHog | http://localhost:8025 | 攔截所有註冊驗證與密碼重設信件 |
| PostgreSQL | `localhost:5432` | `musicroom` / `musicroom` / `musicroom` |

---

## 測試與壓力基準

可直接從專案根目錄執行：

```bash
make test              # 一次執行後端 Go 單元測試 + 前端 Jest 測試
make test-integration  # 資料庫整合測試（需先啟動容器）
make e2e               # 端對端全套測試（含 Bonus VI.2 鄰近推播）
```

或分開執行：

```bash
cd musicroom-backend && make test
cd musicroom-app && npm test               # 前端單元與情境測試（無需伺服器或手機）
```

加分功能專屬情境測試：
- **模擬 IoT / 鄰近推播（Bonus VI.2）**：[`beacon.test.tsx`](musicroom-app/src/proximity/__tests__/beacon.test.tsx) 與 [`beacon_test.go`](musicroom-backend/e2e/beacon_test.go)
- **純前端離線模式（Bonus VI.4）**：[`scenario.test.tsx`](musicroom-app/src/offline/__tests__/scenario.test.tsx)

`k6` 壓測腳本與實測容量數據見 [`musicroom-backend/docs/BENCHMARK.md`](musicroom-backend/docs/BENCHMARK.md)。

---

## 專案文件導覽（`docs/`）

| 文件 | 說明 |
| :--- | :--- |
| [`docs/walkthrough.md`](docs/walkthrough.md) | 雙語技術架構深度導覽、演算法推導與口試答辯 Q&A（ZH / EN） |
| [`docs/soutenance.html`](docs/soutenance.html) | 互動式終端機風格架構展示頁與請求流向模擬器（FR / ZH-TW） |
| [`docs/adr/0001-offline-mode-client-only.md`](docs/adr/0001-offline-mode-client-only.md) | 離線模式純前端架構決策紀錄（ADR） |
| [`musicroom-backend/docs/BENCHMARK.md`](musicroom-backend/docs/BENCHMARK.md) | `k6` 負載測試報告與瓶頸容量分析 |
| [`docs/TODO.md`](docs/TODO.md) | 規格稽核對照表與開發里程碑紀錄（ZH / EN） |
| [`docs/SOP.md`](docs/SOP.md) | 人機協作開發與文件維護規範 |
| [`docs/en.subject.pdf`](docs/en.subject.pdf) | 42 官方專案規格書（Version 6） |

## 團隊致謝（Credits）

本專案為 42 Paris 團隊協作成果，完整保留所有隊友（**Gautier Chauvot**、**bifernan / Superinspired**、**Kai-Erh Yeh**）之 Git 提交與作者紀錄，上游團隊倉儲與歷史請見本倉儲 `git log`。

---

<br/>

<p align="right">
  <a href="#musicroom-zh">
    <img src="https://img.shields.io/badge/-TOP-sienna?style=for-the-badge" alt="TOP" />
  </a>
</p>

# MusicRoom <a id="musicroom-en"></a>

Collaborative music platform: live voting events (**Music Track Vote**), real-time multi-user playlists (**Music Playlist Editor**), friends & 4-tier profile privacy, Google OAuth 2.0 (PKCE), Free/Premium subscriptions, simulated IoT proximity notifications, and client-only offline mode.

| Directory | Stack |
| :--- | :--- |
| [`musicroom-backend/`](./musicroom-backend) | Go 1.25 + Echo v4 + PostgreSQL 16 (`sqlc`, `golang-migrate`) + Gorilla WebSocket |
| [`musicroom-app/`](./musicroom-app) | React Native / Expo **SDK 58** + TypeScript (Android, iOS, Responsive Web) |

---

## Quick Start

### 1. Configure Environment Variables (`musicroom-backend/.env`)

```bash
cd musicroom-backend
cp .env.example .env
```

Edit `musicroom-backend/.env` before starting the stack:

```dotenv
# Required for signing JWT access tokens (generate with: openssl rand -hex 32)
JWT_SECRET=<your-strong-random-jwt-secret>

# Required for Google OAuth sign-in & account linking (Google Cloud Console -> Web OAuth Client)
GOOGLE_CLIENT_ID=<your-google-oauth-web-client-id>
GOOGLE_CLIENT_SECRET=<your-google-oauth-client-secret>
# Use your ngrok domain for mobile testing, or http://localhost:8080/auth/google/callback for local web only
GOOGLE_REDIRECT_URL=https://<your-ngrok-domain>/auth/google/callback

# Required for exposing the local API over HTTPS to physical phones via start-ngrok.sh
NGROK_AUTHTOKEN=<your-ngrok-authtoken>
NGROK_DOMAIN=<your-static-ngrok-domain, e.g. your-domain.ngrok-free.dev>
```

> **Google Cloud Console setup (for Google OAuth):**
> 1. Add `https://<your-ngrok-domain>/auth/google/callback` (and `http://localhost:8080/auth/google/callback` for local Web testing) under **Authorized redirect URIs** in your OAuth 2.0 Web Client.
> 2. If your OAuth consent screen is in **Testing** mode, add the Gmail accounts you will test with under **Test users**.
>
> **Local-only / E2E mode:** Leave `GOOGLE_*` and `NGROK_*` empty to run locally without Google Sign-In or a phone (Google routes return `503` by design and `make e2e` skips the Google OAuth check automatically). Never commit `.env` or `.env.smtp` — both are git-ignored.

---

### 2. Start Backend & Seed Demo Data

**Terminal 1 (Backend + PostgreSQL + MailHog + Adminer):**
```bash
cd musicroom-backend
make up           # alias for `make docker-up`
```

Once the API is healthy (`curl http://localhost:8080/health` returns `{"status":"ok"}`), load the demo dataset in another terminal (required for demo accounts such as `alice@musicroom.local`):

```bash
cd musicroom-backend
make seed
```

---

### 3. Run the Client (Mobile or Web)

#### Option A — Physical Phone via Expo Go (Android / iOS)

**Terminal 2 (HTTPS tunnel to backend API):**
```bash
cd musicroom-backend
./scripts/start-ngrok.sh
```

**Terminal 3 (Expo Metro + Cloudflare tunnel):**
```bash
cd musicroom-app
npm install
./scripts/start-cf-tunnel.sh
```

On your phone:
1. Install **Expo Go** from Google Play (Android) or the App Store (iOS).
   - **Android**: open **Expo Go**, tap **`Scan QR code`**, and scan the QR code from Terminal 3.
   - **iOS**: scan the QR code from Terminal 3 directly with the native **Camera** app to open it in Expo Go.
   - Grant **Location** permission when prompted if you plan to test `time_and_location` voting events or nearby alerts.
2. `start-cf-tunnel.sh` automatically reads `NGROK_DOMAIN` from `musicroom-backend/.env`. You can also override the API URL anytime on the Login screen via **`CONFIGURE SERVER URL`** → `https://<your-ngrok-domain>` → **`SAVE`**.
3. Sign in with any of the following:
   - **Demo account** (after `make seed`): `alice@musicroom.local` / `Password123!`
   - **Google OAuth**: tap **`SIGN IN WITH GOOGLE`** (on ngrok's free tier, tap **Visit Site** if the interstitial page appears)
   - **New account**: tap **`REGISTER NEW ACCOUNT`** and open the activation link in the email caught by MailHog at http://localhost:8025

#### Option B — Responsive Web Client (Local)

```bash
cd musicroom-app
npm install
npm run web        # opens Metro Web on http://localhost:8081 (allowed in CORS_ORIGINS)
```

---

## Cleanup & Reset

Stop the ngrok and Expo/Cloudflare tunnels with `Ctrl+C`, then run from the **repository root** (delegates cleanly to `musicroom-backend/Makefile` and `musicroom-app/`):

```bash
make help    # List all root commands (up / down / seed / web / test / clean / fclean / re)
make down    # Stop backend containers (keeps database data; alias for `make docker-down`)
make clean   # Stop containers and remove backend `bin/` + app caches (`.expo/`, `dist/`, `web-build/`)
make fclean  # Full reset: wipe containers, DB volume (`pgdata`), local image, app `node_modules/`, and `.tools/` (preserves `.env`)
make re      # Run `fclean` followed by `up` for a fresh rebuild from scratch
```

> To reset only the backend without deleting `musicroom-app/node_modules/`, run `make clean` or `make fclean` inside `musicroom-backend/`.

---

## Services

| Service | URL | Credentials / Notes |
| :--- | :--- | :--- |
| API | http://localhost:8080 | Health check: `/health` |
| Swagger UI | http://localhost:8080/swagger/index.html | Auto-generated OpenAPI 2.0 reference |
| Adminer | http://localhost:8090 | Server `postgres`, user/pass/db `musicroom` |
| MailHog | http://localhost:8025 | Catches all outgoing verification & password-reset emails |
| PostgreSQL | `localhost:5432` | `musicroom` / `musicroom` / `musicroom` |

---

## Testing & Load Benchmarks

Run from the repository root:

```bash
make test              # Run backend Go unit tests + app Jest tests
make test-integration  # Integration tests against a throwaway DB (stack must be up)
make e2e               # Full end-to-end suite against the running stack
```

Or run each workspace individually:

```bash
cd musicroom-backend && make test
cd musicroom-app && npm test               # App unit & scenario tests, no server or phone needed
```

Dedicated bonus scenario suites:
- **Beacon / proximity (VI.2)**: [`beacon.test.tsx`](musicroom-app/src/proximity/__tests__/beacon.test.tsx) (alerts as the phone moves) and [`beacon_test.go`](musicroom-backend/e2e/beacon_test.go) (server-side range filtering).
- **Offline mode (VI.4)**: [`scenario.test.tsx`](musicroom-app/src/offline/__tests__/scenario.test.tsx) (network loss, outbox queueing, reconnect sync & conflict resolution).

Load benchmark scripts (`k6`) and measured capacity results live in [`musicroom-backend/docs/BENCHMARK.md`](musicroom-backend/docs/BENCHMARK.md).

---

## Documentation (`docs/`)

| Document | Description |
| :--- | :--- |
| [`docs/walkthrough.md`](docs/walkthrough.md) | Bilingual technical walkthrough, architecture deep-dive & defense Q&A (EN / ZH) |
| [`docs/soutenance.html`](docs/soutenance.html) | Interactive terminal-themed architecture visualizer & defense notebook (FR / ZH-TW) |
| [`docs/adr/0001-offline-mode-client-only.md`](docs/adr/0001-offline-mode-client-only.md) | Offline mode client-only Architecture Decision Record (ADR) |
| [`musicroom-backend/docs/BENCHMARK.md`](musicroom-backend/docs/BENCHMARK.md) | `k6` load benchmark report and capacity analysis |
| [`docs/TODO.md`](docs/TODO.md) | Specification audit & progress board (EN / ZH) |
| [`docs/SOP.md`](docs/SOP.md) | Human-AI collaboration & living-artifacts SOP |
| [`docs/en.subject.pdf`](docs/en.subject.pdf) | Official 42 project specification (Version 6) |

## Credits

Built collaboratively as a 42 Paris team project by **Gautier Chauvot**, **bifernan (Superinspired)**, and **Kai-Erh Yeh**. Full teammate commit history and authorship are preserved in `git log`.
