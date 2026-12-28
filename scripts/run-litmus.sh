#!/usr/bin/env bash
# WebDAV conformance against an empty disposable local instance.
source "$(dirname "$0")/test-runtime.sh"
start_app
run_litmus "${TESTS:-basic copymove props}"
