#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/test-runtime.sh"
npm run build --prefix cli
cat >> "$appdir/wrangler.toml" <<'END'

[[r2_buckets]]
binding = "HISTORY"
bucket_name = "davflare-test-history"
END
start_app
node scripts/test-actions.mjs
