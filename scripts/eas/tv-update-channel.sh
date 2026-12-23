#!/usr/bin/env bash
# Puts the Android TV build on the `tv` update channel, in this checkout only. The two "Start
# native builds" and "Publish update" workflows run it before they build or fingerprint.
#
# Both files it edits count towards the phones' fingerprints, so the same change on main would
# cut the installed phone builds off from their updates. Move it into the files, and delete this
# script, with the next change that needs new phone builds anyway.
set -euo pipefail
cd "$(dirname "$0")/../.."

# The override, as in the production profile: the runtime EAS records is then this checkout's.
jq '.build["production-apk-tv"].channel = "tv"
  | .build["production-apk-tv"].env.EXPO_UPDATES_WORKFLOW_OVERRIDE = "managed"' \
  eas.json > eas.json.tmp
mv eas.json.tmp eas.json

# A custom build writes the channel and the runtime into the app only when asked.
config=.eas/build/android-production-tv.yml
grep -q "eas/configure_eas_update" "$config" ||
  sed -i 's|^    - eas/configure_android_version$|    - eas/configure_eas_update\n&|' "$config"
grep -q "eas/configure_eas_update" "$config"
