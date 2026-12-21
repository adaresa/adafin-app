#!/usr/bin/env bash
# Commits a walk's screenshots, made small, to the branch it ran on: keep.sh <folder> <name>
set -euo pipefail
out=$1 name=$2
rm -rf keep && mkdir -p "keep/$name"
find "$out" -name '*.png' ! -path '*/screenshot-*' | sort | while read -r shot; do
  case $(basename "$shot") in screenshot*) continue ;; esac
  ffmpeg -nostdin -loglevel error -y -i "$shot" -vf scale=540:-2 -q:v 6 "keep/$name/$(basename "$shot" .png).jpg"
done
cp "$out"/*.txt "keep/$name/" 2> /dev/null || true
git config user.name "app walk" && git config user.email "noreply@github.com"
for _ in 1 2 3 4 5 6; do
  git fetch -q origin "$GITHUB_REF_NAME" && git checkout -q -f FETCH_HEAD
  rm -rf "e2e/walk/results/$name" && mkdir -p e2e/walk/results && cp -r "keep/$name" "e2e/walk/results/$name"
  git add -f "e2e/walk/results/$name" && git -c core.hooksPath=/dev/null commit -qm "Keep the walk's screenshots: $name"
  git push -q "https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY" "HEAD:$GITHUB_REF_NAME" && exit 0
  sleep $((RANDOM % 10 + 3))
done
exit 1
