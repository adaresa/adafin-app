#!/usr/bin/env bash
# Queues an EAS build for the "Start native builds" workflow without putting its owner in the public
# log: eas-cli prints the Apple team, which is a person's full name and id. Prints the build's id and
# link; when it fails, eas-cli's own words with the lines about the account left out.
#   scripts/eas/queue-build.sh "iPhone" --profile production --platform ios
set -uo pipefail
label=$1
shift
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

without_account() {
  sed -E \
    -e '/Project Credentials Configuration/,/All credentials are ready/d' \
    -e '/[Tt]eam|Individual|Serial Number|Portal ID|Key ID|[Ll]ogged in|[Ss]igned in/s/.*/[line about the account hidden]/' \
    -e 's/\b[A-Z0-9]{10}\b/[id hidden]/g' \
    -e 's/[^[:space:]/]+@[^[:space:]/]+\.[^[:space:]/]+/[address hidden]/g'
}

if bunx eas-cli build "$@" --non-interactive --no-wait --json > "$work/build.json" 2> "$work/log" &&
  id=$(jq -er '.[0].id' "$work/build.json" 2> /dev/null); then
  line="$label build: $id"
  echo "$line"
  grep -oE 'https://expo\.dev/[^[:space:]]+/builds/[0-9a-f-]+' "$work/log" | sort -u
  echo "$line" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
else
  cat "$work/log" "$work/build.json" | without_account
  echo "::error::EAS did not queue the $label build. Its answer is above."
  exit 1
fi
