#!/usr/bin/env bash
# The watch app on simulated watches: run.sh [watch name ...]. Pictures go to $PICTURES, a folder per watch.
set -euo pipefail
cd "$(dirname "$0")"
pictures=${PICTURES:-$PWD/pictures}
[ $# -gt 0 ] || set -- "Apple Watch Series 11 (46mm)"
command -v xcodegen > /dev/null || brew install --quiet xcodegen
xcodegen generate --quiet
# Spotlight reading a build and a fresh simulator takes the Mac the tests need.
[ -z "${CI:-}" ] || sudo mdutil -a -i off > /dev/null 2>&1 || true
node standin.mjs 8099 &
trap 'kill %1' EXIT
failed=0
# A watch that just started is busy for minutes, and tests against it only find that out.
settle() {
  local load
  for _ in $(seq 40); do
    load=$(sysctl -n vm.loadavg | tr -d '{}' | awk '{ print int($1) }')
    [ "$load" -ge 8 ] || break
    sleep 10
  done
  echo "Load before the tests: $load"
}
for watch; do
  # The newest system that has this watch.
  id=$(xcrun simctl list devices available | grep -F "$watch (" | tail -1 | grep -oE "[0-9A-F-]{36}")
  xcrun simctl bootstatus "$id" -b > /dev/null
  # On a hosted Mac its push service tries Apple without a pause, which slows everything (e2e/walk/machine.sh).
  xcrun simctl spawn "$id" launchctl bootout system/com.apple.apsd || true
  folder="$pictures/$(echo "$watch" | tr -dc '[:alnum:]')"
  rm -rf "$folder" result.xcresult && mkdir -p "$folder"
  code=0
  build=(-project AdafinWatchTests.xcodeproj -scheme AdafinWatch -destination "id=$id" -derivedDataPath build)
  xcodebuild build-for-testing "${build[@]}" > "$folder/xcodebuild.log" 2>&1 || code=$?
  if [ "$code" = 0 ]; then
    settle
    xcodebuild test-without-building "${build[@]}" -retry-tests-on-failure -test-iterations 3 \
      -resultBundlePath result.xcresult >> "$folder/xcodebuild.log" 2>&1 || code=$?
  fi
  grep -E "error:|Test Case .*(passed|failed)|warning: .*AdafinWatch" "$folder/xcodebuild.log" | sort -u || tail -60 "$folder/xcodebuild.log"
  [ ! -d result.xcresult ] || xcrun xcresulttool export attachments --path result.xcresult --output-path "$folder" || true
  # By name, and no larger than a page needs. A session can read a log where it cannot reach artifacts.
  python3 pictures.py "$folder"
  xcrun simctl shutdown "$id" || true
  [ "$code" = 0 ] || failed=$code
done
exit "$failed"
