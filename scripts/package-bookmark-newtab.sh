#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
exec bash "$root/scripts/package-extension.sh" "${1:-$root/dist-extension}" newtab
