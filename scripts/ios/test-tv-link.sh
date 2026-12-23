#!/usr/bin/env bash
# The certificate a TV knows this phone by, read back and used by the Security framework itself.
set -euo pipefail
cd "$(dirname "$0")/../.."
test_dir=$(mktemp -d "${TMPDIR:-/tmp}/adafin-tv-link.XXXXXX")
trap 'rm -rf "$test_dir"' EXIT
swiftc -module-cache-path "$test_dir/modules" \
  modules/tv-link/ios/SelfSignedCertificate.swift tests/native/SelfSignedCertificateTests.swift \
  -o "$test_dir/test"
"$test_dir/test"
