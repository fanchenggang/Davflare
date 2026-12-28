# Source from local E2E runners. Isolate runtime config, credentials, assets and R2 from the developer's instance.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
ROOT="$PWD"
PORT="${PORT:-8788}"
BASE="http://127.0.0.1:$PORT"
WEBDAV_USER="${WEBDAV_USER:-admin}"
WEBDAV_PASS="${WEBDAV_PASS:-$(openssl rand -hex 16)}"
SITES_HOST="${SITES_HOST:-sites.e2e.test}"
export BASE WEBDAV_USER WEBDAV_PASS SITES_HOST
unset MOUNTS_KEY
target="${DAVFLARE_TARGET:-workers}"
case "$target" in
  workers) build_path=build; build_script=build; runtime=(dev --local) ;;
  pages) build_path=pages/build; build_script=build:pages; runtime=(pages dev build) ;;
  *) echo "Unknown DAVFLARE_TARGET: $target" >&2; exit 1 ;;
esac
if [[ "${SKIP_BUILD:-0}" != 1 || ! -f "$build_path/index.html" ]]; then npm run "$build_script"; fi
# Git Bash emulates ln -s by copying the entire dependency tree. On Windows,
# let Node resolve dependencies from the parent of the isolated test directory.
if [[ "${OS:-}" == Windows_NT ]]; then
  mkdir -p "$ROOT/redesign-artifacts"
  testdir="$(mktemp -d "$ROOT/redesign-artifacts/runtime.XXXXXXXX")"
else
  testdir="$(mktemp -d)"
fi
app_pid=""
worker_pid=""
cleanup_app() {
  local rc=$?
  for pid in "$app_pid" "$worker_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  rm -rf "$testdir"
  return "$rc"
}
trap cleanup_app EXIT
cp -R worker functions extension shared "$testdir/"
appdir="$testdir"
if [[ "$target" == pages ]]; then
  appdir="$testdir/pages"
  mkdir "$appdir"
  cp -R pages/functions pages/wrangler.toml "$appdir/"
else
  cp wrangler.toml "$appdir/"
fi
cp -R "$build_path" "$appdir/build"
mkdir -p "$testdir/src/app"
cp src/app/stringsDictionary.ts "$testdir/src/app/"
if [[ "${OS:-}" != Windows_NT ]]; then ln -s "$ROOT/node_modules" "$testdir/node_modules"; fi
wrangler="$ROOT/node_modules/.bin/wrangler"
export WRANGLER_SEND_METRICS=false
start_app() {
  if curl -s --noproxy '*' --max-time 2 "$BASE/" -o /dev/null; then
    echo "Test port $PORT already in use" >&2; return 1
  fi
  echo "Testing $target on $BASE"
  (
    cd "$appdir"
    umask 077
    # Pages on Windows can resolve .dev.vars relative to the parent package.
    # Use the isolated test bindings explicitly, never the user's configuration.
    if [[ "$target" == pages && "${OS:-}" == Windows_NT ]]; then
      runtime+=(--binding "WEBDAV_USERNAME=$WEBDAV_USER" --binding "WEBDAV_PASSWORD=$WEBDAV_PASS")
      if [[ -n "${SITES_HOST:-}" ]]; then runtime+=(--binding "SITES_HOST=$SITES_HOST"); fi
      if [[ -n "${MOUNTS_KEY:-}" ]]; then runtime+=(--binding "MOUNTS_KEY=$MOUNTS_KEY"); fi
    fi
    node --input-type=module <<'JS' > .dev.vars
const { WEBDAV_USER, WEBDAV_PASS, SITES_HOST, MOUNTS_KEY } = process.env;
for (const [key, value] of Object.entries({ WEBDAV_USERNAME: WEBDAV_USER, WEBDAV_PASSWORD: WEBDAV_PASS, SITES_HOST, MOUNTS_KEY })) {
  if (value) console.log(key + "=" + JSON.stringify(value));
}
JS
    exec "$wrangler" "${runtime[@]}" --ip 127.0.0.1 --port "$PORT" --inspector-port 0 \
      --persist-to "$testdir/state"
  ) >"$testdir/app.log" 2>&1 &
  app_pid=$!
  for _ in {1..60}; do
    kill -0 "$app_pid" 2>/dev/null || break
    if curl -fs --noproxy '*' --max-time 2 -u "$WEBDAV_USER:$WEBDAV_PASS" "$BASE/api/storage" -o /dev/null; then return; fi
    sleep 1
  done
  echo "Local $target failed to start" >&2
  grep -i -A3 'error' "$testdir/app.log" | tail -25 >&2 || true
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
