# Source from local E2E runners. Isolate Pages config, credentials, assets and R2 from the developer's instance.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ROOT="$PWD"
PORT="${PORT:-8788}"
BASE="http://127.0.0.1:$PORT"
WEBDAV_USER="${WEBDAV_USER:-admin}"
WEBDAV_PASS="${WEBDAV_PASS:-$(openssl rand -hex 16)}"
SITES_HOST="${SITES_HOST:-sites.e2e.test}"
export BASE WEBDAV_USER WEBDAV_PASS SITES_HOST
if [[ "${SKIP_BUILD:-0}" != 1 || ! -f build/index.html ]]; then npm run build; fi
testdir="$(mktemp -d)"
pages_pid=""
worker_pid=""
cleanup_pages() {
  local rc=$?
  for pid in "$pages_pid" "$worker_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  rm -rf "$testdir"
  return "$rc"
}
trap cleanup_pages EXIT
cp -R build functions extension shared wrangler.toml "$testdir/"
mkdir -p "$testdir/src/app"
cp src/app/stringsDictionary.ts "$testdir/src/app/"
ln -s "$ROOT/node_modules" "$testdir/node_modules"
wrangler="$ROOT/node_modules/.bin/wrangler"
export WRANGLER_SEND_METRICS=false
start_pages() {
  if curl -s --noproxy '*' --max-time 2 "$BASE/" -o /dev/null; then
    echo "Test port $PORT already in use" >&2; return 1
  fi
  (
    cd "$testdir"
    exec "$wrangler" pages dev build --ip 127.0.0.1 --port "$PORT" --inspector-port 0 \
      --binding "WEBDAV_USERNAME=$WEBDAV_USER" --binding "WEBDAV_PASSWORD=$WEBDAV_PASS" \
      --binding "SITES_HOST=$SITES_HOST" --persist-to "$testdir/state" "$@"
  ) >"$testdir/pages.log" 2>&1 &
  pages_pid=$!
  for _ in {1..60}; do
    kill -0 "$pages_pid" 2>/dev/null || break
    if curl -fs --noproxy '*' --max-time 2 -u "$WEBDAV_USER:$WEBDAV_PASS" "$BASE/api/storage" -o /dev/null; then return; fi
    sleep 1
  done
  echo "Local Pages failed to start" >&2
  grep -i -A3 'error' "$testdir/pages.log" | tail -25 >&2 || true
  return 1
}

run_litmus() {
  if ! command -v litmus >/dev/null; then
    echo "Install litmus to run WebDAV conformance tests (Ubuntu: apt-get install litmus)." >&2
    return 1
  fi
  # Keep debug.log, child.log and all test objects in the disposable environment.
  (cd "$testdir" && TESTS="$1" litmus "$BASE/webdav/" "$WEBDAV_USER" "$WEBDAV_PASS")
  echo "== litmus OK =="
}
