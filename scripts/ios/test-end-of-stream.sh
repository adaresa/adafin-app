#!/usr/bin/env bash
# Telling a lost connection from the end of a video is plain arithmetic: swiftc alone runs it.
set -euo pipefail
cd "$(dirname "$0")/../.."
test_dir=$(mktemp -d "${TMPDIR:-/tmp}/streamyfin-end-of-stream.XXXXXX")
trap 'rm -rf "$test_dir"' EXIT
swiftc -module-cache-path "$test_dir/modules" \
  modules/mpv-player/ios/NativePlayer/EndOfStream.swift tests/native/EndOfStreamTests.swift \
  -o "$test_dir/test"
"$test_dir/test"
