#!/usr/bin/env bash
# Run the production Web build and unpacked ZIP candidates in disposable profiles.
set -euo pipefail
cd "$(dirname "$0")/.."
unset WEBDAV_USER WEBDAV_PASS DAVFLARE_TARGET DAVFLARE_COMPAT OLD PW SHOTS TRIAL_SHOT
export SKIP_BUILD=1
CHROMIUM="${CHROMIUM:-$(node -p 'require("playwright").chromium.executablePath()')}"
export CHROMIUM
if [[ ! -x "$CHROMIUM" ]]; then
  echo "Run npx --no-install playwright install chromium first" >&2
  exit 1
fi
test -s build/index.html

# Each suite owns its account, port, Wrangler process and storage. Let the
# runtime's EXIT trap clean up on failure as well as on success.
run_suite() (
  PORT="$(node -e 'const s=require("net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')"
  source scripts/test-runtime.sh
  unset SITES_HOST
  start_app
  node "scripts/test-$1.cjs"
)

run_suite browser-drive
(
  ext="$(mktemp -d)"
  trap 'rm -rf "$ext"' EXIT
  unzip -q dist-extension/davflare-extension.zip -d "$ext"
  # The drive exercised in the new-tab build must be identical in both
  # other packages. Neither the manifest nor native override is interchangeable.
  node - "$ext/manifest.json" <<'JS'
const assert = require("node:assert/strict");
const standard = require(process.argv[2]);
assert.equal(standard.chrome_url_overrides, undefined);
assert.equal(standard.version, require("./extension/manifest.json").version);
JS
  for zip in dist-extension/davflare-bookmark-newtab.zip dist-extension/chrome-store/davflare-chrome-store.zip; do
    unzip -p "$zip" drive/drive.js | cmp - "$ext/drive/drive.js"
  done
  node scripts/test-extension-trial.cjs "$ext"
)
run_suite shared-library
run_suite workspaces
run_suite collections
