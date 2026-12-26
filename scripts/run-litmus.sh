#!/usr/bin/env bash
# WebDAV conformance against an empty disposable Pages instance.
source "$(dirname "$0")/test-pages.sh"
start_pages
run_litmus "${TESTS:-basic copymove props}"
