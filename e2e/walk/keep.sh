#!/usr/bin/env bash
# Commits a walk's screenshots, made small, to the branch it ran on: keep.sh <folder> <name> [area]
set -euo pipefail
out=$(cd "$1" && pwd) name=$2 area=${3:-}
rm -rf keep && mkdir -p "keep/$name"
find "$out" -name '*.png' | sort | while read -r shot; do
  # Only the walk's own shots, not the ones Maestro takes of its steps.
  case $(basename "$shot") in ${area:-[a-z]}*-[0-9][0-9]-*) ;; *) continue ;; esac
  ffmpeg -nostdin -loglevel error -y -i "$shot" -vf scale=1280:-2 -q:v 4 "keep/$name/$(basename "$shot" .png).jpg"
done
cp "$out"/*.txt "keep/$name/" 2> /dev/null || true
git config user.name "app walk" && git config user.email "noreply@github.com"
for _ in 1 2 3 4 5 6; do
  git fetch -q origin "$GITHUB_REF_NAME" && rm -rf .walk-tree && git worktree prune
  git worktree add -q --detach .walk-tree FETCH_HEAD
  mkdir -p ".walk-tree/e2e/walk/results/$name" && cp -r "keep/$name/." ".walk-tree/e2e/walk/results/$name/"
  git -C .walk-tree add -f "e2e/walk/results/$name"
  git -C .walk-tree -c core.hooksPath=/dev/null commit -qm "Keep the walk's screenshots: $name $area" || exit 0
  git -C .walk-tree push -q "https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY" "HEAD:$GITHUB_REF_NAME" && exit 0
  sleep $((RANDOM % 10 + 3))
done
exit 1
