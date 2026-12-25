#!/usr/bin/env bash
# The watch app's rules: which device it controls, what it shows between two reports, what it offers to skip.
set -euo pipefail
cd "$(dirname "$0")/../.."
test_dir=$(mktemp -d "${TMPDIR:-/tmp}/adafin-watch-remote.XXXXXX")
trap 'rm -rf "$test_dir"' EXIT
swiftc -module-cache-path "$test_dir/modules" \
  targets/AdafinWatch/Account.swift targets/AdafinWatch/Playback.swift tests/native/WatchRemoteTests.swift \
  -o "$test_dir/test"
"$test_dir/test"
