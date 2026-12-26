#!/usr/bin/env bash
# Explicit opt-in only. The installed source and the standard zip stay untouched.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root/dist-extension}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
bash "$root/scripts/package-extension.sh" "$tmp"
unzip -q "$tmp/davflare-extension.zip" -d "$tmp/newtab"
cd "$tmp/newtab"
node <<'JS'
const fs=require("node:fs");
const manifest=require("./manifest.json");
manifest.name+=" · Bookmark New Tab";
manifest.chrome_url_overrides={newtab:"bookmarks.html"};
fs.writeFileSync("manifest.json",JSON.stringify(manifest,null,2));
const file="bookmarksApp.js";
const source=fs.readFileSync(file,"utf8");
const original='var requested = params ? params.get("view") : null;';
if(!source.includes(original))throw Error("Review the new tab route before packaging");
fs.writeFileSync(file,source.replace(original,'var requested = params?.get("view") || "bookmarks";'));
JS
zip -qrX "$tmp/davflare-bookmark-newtab.zip" .
mv "$tmp/davflare-bookmark-newtab.zip" "$out/"
