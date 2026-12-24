#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
test_dir=$(mktemp -d "${TMPDIR:-/tmp}/adafin-mpv-tls.XXXXXX")
trap 'rm -rf "$test_dir"' EXIT
swiftc -module-cache-path "$test_dir/modules" \
  modules/mpv-player/ios/MpvTls.swift modules/mpv-player/ios/MpvTrustAnchors.swift \
  modules/mpv-player/ios/MpvPublicCAs.swift \
  tests/native/MpvTlsTests.swift \
  -o "$test_dir/test"
openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=Stranger" \
  -keyout "$test_dir/stranger.key" -out "$test_dir/stranger.pem" 2>/dev/null
"$test_dir/test" modules/mpv-player/ios/Resources/mozilla-cas.pem "$test_dir/stranger.pem"
