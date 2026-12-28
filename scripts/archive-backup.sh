#!/usr/bin/env bash
# Configure rclone remotes outside this repository. Never delete destination files.
set -euo pipefail
: "${DAVFLARE_SOURCE:?Set a read-only rclone WebDAV or R2 remote}"
: "${DAVFLARE_BACKUP:?Set a separate private rclone destination}"
src=${DAVFLARE_SOURCE%/}
dest=${DAVFLARE_BACKUP%/}
if [[ "$src" != ?*:* || "$dest" != ?*:* || "${src%%:*}" == "${dest%%:*}" || "$src" == -* || "$dest" == -* ]]; then
  echo "Choose distinct source and destination remotes" >&2
  exit 2
fi
stamp=$(date -u +%Y%m%dT%H%M%SZ)
rclone copy "$src" "$dest/current" --backup-dir "$dest/history/$stamp" --checksum --retries 3
# WebDAV and an object store may have no common hash. In that case
# --checksum falls back to size and can skip a changed file of equal size.
differ=$(mktemp)
trap 'unlink "$differ"' EXIT
if ! rclone check "$src" "$dest/current" --one-way --download --differ "$differ"; then
  [[ -s "$differ" ]] || exit 1
  rclone copy "$src" "$dest/current" --backup-dir "$dest/history/$stamp-repair" \
    --files-from-raw "$differ" --ignore-times --retries 3
  rclone check "$src" "$dest/current" --one-way --download
fi
