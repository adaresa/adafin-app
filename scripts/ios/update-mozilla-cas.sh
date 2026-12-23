#!/usr/bin/env bash
# Rewrites modules/mpv-player/ios/Resources/mozilla-cas.pem (see MpvPublicCAs.swift) from the newest certifi,
# Mozilla's CA list as a Python package. Run it now and then before a native iPhone build; it changes the
# iOS fingerprint.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(mktemp -d "${TMPDIR:-/tmp}/adafin-cas.XXXXXX")
trap 'rm -rf "$work"' EXIT
python3 -m pip download --quiet --no-deps --dest "$work" certifi
python3 -I - "$work"/certifi-*.whl modules/mpv-player/ios/Resources/mozilla-cas.pem <<'PYTHON'
import re, sys, zipfile

wheel, target = sys.argv[1:]
version = re.search(r"certifi-([\d.]+)-", wheel).group(1)
source = zipfile.ZipFile(wheel).read("certifi/cacert.pem").decode()
entries = re.findall(r'# Label: "(.*)"\n(?:#.*\n)*(-----BEGIN CERTIFICATE-----\n[^-]+-----END CERTIFICATE-----\n)', source)
assert len(entries) == source.count("BEGIN CERTIFICATE") > 100
head = f"# Mozilla's CA list (MPL-2.0), from certifi {version}. Written by scripts/ios/update-mozilla-cas.sh.\n"
with open(target, "w") as file:
    file.write(head + "".join(f"\n# {name}\n{pem}" for name, pem in entries))
print(f"{len(entries)} CAs from certifi {version}")
PYTHON
