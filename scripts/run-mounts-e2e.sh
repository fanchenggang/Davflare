#!/usr/bin/env bash
PORT="${PORT:-8876}"
source "$(dirname "$0")/test-runtime.sh"
worker_port="${MOUNT_PORT:-8875}"
mkdir "$testdir/adapter"
cp examples/mount-worker/{worker.js,wrangler.toml} "$testdir/adapter/"
(
  cd "$testdir"
  exec "$wrangler" dev --local --config adapter/wrangler.toml --port "$worker_port" --inspector-port 0 --ip 127.0.0.1
) >"$testdir/worker.log" 2>&1 &
worker_pid=$!
ready=0
for _ in {1..40}; do
  kill -0 "$worker_pid" || { tail -20 "$testdir/worker.log"; exit 1; }
  if curl -fs --noproxy '*' --max-time 2 "http://127.0.0.1:$worker_port/v1/capabilities?profile=demo" -o /dev/null; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "Mount worker failed to start" >&2; exit 1; }
cat >> "$appdir/wrangler.toml" <<'EOF'

[[services]]
binding = "MOUNT_WORKER_EXAMPLE"
service = "davflare-readonly-example"
EOF
export MOUNTS_KEY="$(openssl rand -base64 32)"
if [[ "$target" == pages && "${OS:-}" == Windows_NT ]]; then
  runtime+=(--service MOUNT_WORKER_EXAMPLE=davflare-readonly-example)
fi
start_app
node scripts/mounts-e2e.mjs
