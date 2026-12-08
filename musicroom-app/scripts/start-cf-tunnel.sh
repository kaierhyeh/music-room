#!/usr/bin/env bash

set -euo pipefail

PORT="${PORT:-8081}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TOOLS="$(dirname "$(dirname "$HERE")")/.tools"

CLOUDFLARED="$(command -v cloudflared || true)"
if [[ -z "$CLOUDFLARED" ]]; then
  CLOUDFLARED="$TOOLS/cloudflared"
  if [[ ! -x "$CLOUDFLARED" ]]; then
    [[ "$(uname -s)" == Linux ]] || { echo "Automatic download is Linux only: install cloudflared by hand"; exit 1; }
    case "$(uname -m)" in
      x86_64)        arch=amd64 ;;
      aarch64|arm64) arch=arm64 ;;
      *) echo "Unsupported architecture: $(uname -m)"; exit 1 ;;
    esac
    echo "==> Downloading cloudflared ($arch) into $TOOLS"
    mkdir -p "$TOOLS"
    curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$arch" \
      -o "$CLOUDFLARED.part"
    chmod +x "$CLOUDFLARED.part"
    mv "$CLOUDFLARED.part" "$CLOUDFLARED"
  fi
fi

# The tunnel is pinned to $PORT. If another Metro (e.g. `npm run web`) already
# holds it, Expo would move to another port while the tunnel keeps serving the
# other Metro's manifest, whose bundle URLs the phone cannot reach.
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "!! Port $PORT is already in use:"
  lsof -nP -iTCP:"$PORT" -sTCP:LISTEN | tail -n +2
  echo "!! Stop that process (or run with PORT=<free port>) and retry."
  exit 1
fi

LOG="$(mktemp -t cf-tunnel-XXXXXX.log)"

cleanup() { [[ -n "${CF_PID:-}" ]] && kill "$CF_PID" 2>/dev/null || true; rm -f "$LOG"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

echo "==> Opening a Cloudflare tunnel to localhost:$PORT"
"$CLOUDFLARED" tunnel --url "http://localhost:$PORT" --no-autoupdate > "$LOG" 2>&1 &
CF_PID=$!
# Watchdog: bash runs traps only once the foreground `npx expo` returns, so a
# killed script or a closed terminal would otherwise leave cloudflared behind.
( trap '' HUP INT; while kill -0 $$ 2>/dev/null; do sleep 1; done; kill "$CF_PID" 2>/dev/null ) </dev/null >/dev/null 2>&1 &

URL=""
for _ in $(seq 1 60); do
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG" | head -1 || true)
  [[ -n "$URL" ]] && break
  kill -0 "$CF_PID" 2>/dev/null || { echo "cloudflared exited:"; cat "$LOG"; exit 1; }
  sleep 0.5
done

[[ -n "$URL" ]] || { echo "No tunnel URL after 30s:"; cat "$LOG"; exit 1; }

echo "==> Tunnel up: $URL"
echo "==> Starting Expo (URLs and QR code will point at the tunnel)"
echo

if [[ -z "${EXPO_PUBLIC_API_URL:-}" ]]; then
  BACKEND_ENV="$(dirname "$(dirname "$HERE")")/musicroom-backend/.env"
  NGROK_DOMAIN="$(grep -E '^NGROK_DOMAIN=' "$BACKEND_ENV" 2>/dev/null | tail -1 | cut -d= -f2- | sed -E 's/^["'\'']//; s/["'\'']$//; s#^https?://##; s#/$##' || true)"
  if [[ -n "$NGROK_DOMAIN" ]]; then
    export EXPO_PUBLIC_API_URL="https://$NGROK_DOMAIN"
    echo "==> API: $EXPO_PUBLIC_API_URL (run musicroom-backend/scripts/start-ngrok.sh too)"
  else
    echo "!! NGROK_DOMAIN not found in $BACKEND_ENV: phones will not reach the API"
  fi
fi

export EXPO_PACKAGER_PROXY_URL="$URL"
# No `exec`: the shell must outlive Expo so the EXIT trap stops cloudflared.
npx expo start --port "$PORT" "$@"
