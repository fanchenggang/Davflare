#!/usr/bin/env bash
# Build once and package in staging. Never modify an unpacked extension used by a browser.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root}"
mode="${2:-standard}"
case "$mode" in standard|newtab|both|store) ;; *) echo "Unknown package variant: $mode" >&2; exit 2;; esac
mkdir -p "$out"
out="$(cd "$out" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/package"
# Ship runtime files only. Never include screenshots, READMEs, local builds or secrets.
cd "$root/extension"
cp ./*.js ./*.css ./*.html manifest.json "$tmp/package/"
mkdir -p "$tmp/package/library" "$tmp/package/icons"
cp library/*.js "$tmp/package/library/"
cp icons/icon*.png icons/sponsor-medal.svg "$tmp/package/icons/"
if [[ "$mode" == store ]]; then
  cp -R "$root/docs/chrome-store/_locales" "$tmp/package/"
fi
(cd "$root" && npm run build:extension -- --outDir "$tmp/package/drive")
test -s "$tmp/package/drive/drive.js"
cd "$tmp/package"
package() {
  node - "$1" <<'JS'
const fs = require("node:fs");
const manifest = require("./manifest.json");
const override = manifest.chrome_url_overrides;
if ("options_ui" in manifest || ("chrome_url_overrides" in manifest &&
    (override?.newtab !== "bookmarks.html" || Object.keys(override).length !== 1))) {
  throw Error("Unexpected extension override or options page");
}
const suffix = " · Bookmark New Tab";
if (manifest.name.endsWith(suffix)) manifest.name = manifest.name.slice(0, -suffix.length);
delete manifest.chrome_url_overrides;
if (["newtab", "store"].includes(process.argv[2])) {
  manifest.name += suffix;
  manifest.chrome_url_overrides = {newtab: "bookmarks.html"};
}
if (process.argv[2] === "store") {
  manifest.name = "__MSG_extensionName__";
  manifest.description = "__MSG_extensionDescription__";
  manifest.default_locale = "en";
}
fs.writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
JS
  zip -qrX "$tmp/$2" . -x "*.DS_Store" "*__MACOSX*"
  mv "$tmp/$2" "$out/$2"
  echo "Wrote $out/$2"
}
if [[ "$mode" == store ]]; then
  package store davflare-chrome-store.zip
  exit 0
fi
if [[ "$mode" != newtab ]]; then package standard davflare-extension.zip; fi
if [[ "$mode" != standard ]]; then package newtab davflare-bookmark-newtab.zip; fi
