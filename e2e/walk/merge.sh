#!/usr/bin/env bash
# Merges the branches named in e2e/walk/refs (one a line) into this checkout, to walk pull
# requests before they are merged, alone or together.
set -euo pipefail
git config user.name "app walk" && git config user.email "noreply@github.com"
{ grep -vE '^(#|$)' e2e/walk/refs || true; } | while read -r ref; do
  git fetch -q origin "$ref"
  git -c core.hooksPath=/dev/null merge -q --no-edit FETCH_HEAD
  echo "merged $ref at $(git rev-parse --short FETCH_HEAD)"
done
# The result folder's name, taken now: a later push must not rename a run under way.
echo "walks $(cat e2e/walk/label)"
