#!/usr/bin/env bash
# Ego Lite is local-only. No external instance, profile selection or real bookmark store.
set -euo pipefail
ego-browser skill > /dev/null
# Always generate disposable browser credentials, even in a shell with deployment variables.
unset WEBDAV_USER WEBDAV_PASS
PORT="${PORT:-$(node -e "const s=require('node:net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")}"
source "$(dirname "$0")/test-pages.sh"
npm run build --prefix cli
bash scripts/package-bookmark-newtab.sh "$testdir"
unzip -q "$testdir/davflare-bookmark-newtab.zip" -d "$testdir/build/qa"
cp scripts/ego-chrome-fixture.js "$testdir/build/qa/fixture.js"
node - "$testdir/build/qa" <<'JS'
const fs = require('node:fs');
for (const file of ['bookmarks.html','popup.html','start.html']) {
  const f = process.argv[2] + "/" + file;
  if (fs.existsSync(f)) fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('<head>', '<head><script src="fixture.js"></script>'));
}
JS
start_pages
echo "Ego Lite QA" > "$testdir/qa.txt"
# ego-browser does not inherit shell variables or the current working directory.
node - "$testdir" <<'JS' > "$testdir/inputs.js"
const { BASE, WEBDAV_USER, WEBDAV_PASS, EGO_SPACE_ID } = process.env;
console.log("const qa = " + JSON.stringify({ base:BASE, username:WEBDAV_USER, password:WEBDAV_PASS,
  directory: process.argv[2], space: Number(EGO_SPACE_ID) || null }) + ";");
JS
cat "$testdir/inputs.js" scripts/ego-e2e.mjs | ego-browser nodejs
node scripts/ego-verify.mjs
if [[ -z "${EGO_SPACE_ID:-}" ]]; then
  space=$(cat "$testdir/space")
  ego-browser nodejs -e "const task=await taskSpace($space);await task.finish({keep:[]})"
fi
