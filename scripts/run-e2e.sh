#!/usr/bin/env bash
# Local only. Install dependencies in both the root and cli/ first.
source "$(dirname "$0")/test-runtime.sh"
if [[ ! -x cli/node_modules/.bin/tsc ]]; then echo "Run npm ci --prefix cli first"; exit 1; fi
npm run build --prefix cli
start_app
node scripts/routing-e2e.mjs
node scripts/api-isolation-e2e.mjs
node scripts/storage-share-e2e.mjs
node scripts/bookmarks-e2e.mjs

run_litmus "${LITMUS_TESTS:-basic copymove props}"
