#!/usr/bin/env bash
# Bundles this checkout's JavaScript for a walk: bundle.sh <app> <output folder>, where app is ios,
# android or android-tv. Also writes `native`, the fingerprint of the native code it needs;
# `bundle.sh <app> <output folder> native` writes only that.
set -euo pipefail

app=$1 out=$2
platform=${app%-tv}
EXPO_TV=0
[ "$app" = android-tv ] && EXPO_TV=1
export EXPO_TV NODE_ENV=production EXPO_PUBLIC_WRITE_DEBUG=1
mkdir -p "$out/new"
# Another word than "signed" makes kept iPhone builds be made again, for a change to how walk.yml builds them.
how=$([ "$platform" = ios ] && echo -signed || true)
# The fingerprint leaves the watch app out, so a walk with a watch goes by its sources as well.
[ "${WALK_ON:-}" = iphone-watch ] && how+=-$(git ls-files -s targets/AdafinWatch plugins/withWatchApp.ts | git hash-object --stdin | cut -c1-8)
bunx expo-updates fingerprint:generate --platform "$platform" | jq -r --arg how "$how" '.hash[:16] + $how' > "$out/native" &
fingerprint=$!
if [ "${3:-}" = native ]; then
  wait $fingerprint
  [ -s "$out/native" ]
  exit
fi
if [ "$platform" = ios ]; then
  bunx expo export:embed --platform ios --dev false --reset-cache --entry-file index.ts \
    --bundle-output "$out/new/main.jsbundle" --assets-dest "$out/new" --bytecode
else
  mkdir -p "$out/new/assets"
  bunx expo export:embed --platform android --dev false --reset-cache --entry-file index.ts \
    --bundle-output "$out/new/assets/index.android.bundle" --assets-dest "$out/resources" --bytecode
  rm -rf "$out/resources"
fi
wait $fingerprint
[ -s "$out/native" ]
