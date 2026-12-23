#!/usr/bin/env bash
# Drives a test machine a few steps at a time. The steps and the sign-in arrive encrypted to a key made here, and the
# pictures leave encrypted to results.pub: this repository, its logs and its artifacts are public.
#   live.sh key <name>              makes the key and pushes its public half to e2e/feel/cmd/<run>-<name>.pub
#   live.sh batch <name> <number>   waits for e2e/feel/cmd/<run>-<name>-<number>.age, runs it, packs what it made
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
key="$RUNNER_TEMP/key.age" file="e2e/feel/cmd/$GITHUB_RUN_ID-$2"
remote="https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY"

case $1 in
key)
  umask 077
  age-keygen -o "$key" 2> /dev/null
  git config user.name "app walk" && git config user.email "noreply@github.com"
  for _ in 1 2 3 4 5; do
    git fetch -q "$remote" "$GITHUB_REF_NAME" && rm -rf "$RUNNER_TEMP/tree" && git worktree prune
    git worktree add -q --detach "$RUNNER_TEMP/tree" FETCH_HEAD
    mkdir -p "$RUNNER_TEMP/tree/e2e/feel/cmd"
    age-keygen -y "$key" > "$RUNNER_TEMP/tree/$file.pub"
    git -C "$RUNNER_TEMP/tree" add -f "$file.pub"
    git -C "$RUNNER_TEMP/tree" commit -qm "Public key of a test machine"
    git -C "$RUNNER_TEMP/tree" push -q "$remote" "HEAD:$GITHUB_REF_NAME" && exit 0
    sleep $((RANDOM % 8 + 2))
  done
  exit 1 ;;
batch)
  steps="$RUNNER_TEMP/steps.py" out="$RUNNER_TEMP/out"
  rm -rf "$out" "$steps" packed && mkdir -p "$out" packed
  for _ in $(seq 900); do
    git fetch -q "$remote" "$GITHUB_REF_NAME" 2> /dev/null && git cat-file -e "FETCH_HEAD:$file-$3.age" 2> /dev/null && break
    sleep 4
  done
  git show "FETCH_HEAD:$file-$3.age" | age -d -i "$key" > "$steps"
  if grep -q "^# end" "$steps"; then
    echo "DONE=1" >> "$GITHUB_ENV"
    rm -f "$RUNNER_TEMP/login.json" "$key"
    exit 0
  fi
  OUT="$out" PYTHONPATH="$here" timeout 1500 python3 "$steps" > "$out/said.txt" 2>&1 || echo "steps ended with $?" >> "$out/said.txt"
  tar czf - -C "$out" . | age -R "$here/results.pub" > packed/out.age ;;
esac
