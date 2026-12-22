#!/usr/bin/env bash
# Moves the sign-in to a test machine and the results back, both encrypted:
#   exchange.sh key <name>        makes a one-off key pair and pushes its public half to e2e/real/keys/<run>-<name>
#   exchange.sh login <name>      waits for e2e/real/keys/<run>-<name>.sealed, the sign-in encrypted to that key
#   exchange.sh results <folder>  prints the folder, encrypted to results.pub, into the log
# Nothing about the server or its library is ever readable here: this repository and its logs are public.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
login="$RUNNER_TEMP/login.json" key="$RUNNER_TEMP/key.pem"
remote="https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY"
file="e2e/real/keys/$GITHUB_RUN_ID-${2:-}"

case $1 in
key)
  umask 077
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$key" 2> /dev/null
  git config user.name "app walk" && git config user.email "noreply@github.com"
  for _ in 1 2 3 4 5; do
    git fetch -q "$remote" "$GITHUB_REF_NAME" && rm -rf "$RUNNER_TEMP/tree" && git worktree prune
    git worktree add -q --detach "$RUNNER_TEMP/tree" FETCH_HEAD
    mkdir -p "$RUNNER_TEMP/tree/e2e/real/keys"
    openssl pkey -in "$key" -pubout -outform DER | openssl base64 -A > "$RUNNER_TEMP/tree/$file"
    git -C "$RUNNER_TEMP/tree" add -f "$file"
    git -C "$RUNNER_TEMP/tree" -c core.hooksPath=/dev/null commit -qm "Public key of a test machine"
    git -C "$RUNNER_TEMP/tree" push -q "$remote" "HEAD:$GITHUB_REF_NAME" && exit 0
    sleep $((RANDOM % 8 + 2))
  done
  exit 1 ;;
login)
  umask 077
  for _ in $(seq 240); do
    git fetch -q "$remote" "$GITHUB_REF_NAME" && git cat-file -e "FETCH_HEAD:$file.sealed" 2> /dev/null && break
    sleep 15
  done
  git show "FETCH_HEAD:$file.sealed" | openssl base64 -d -A | openssl pkeyutl -decrypt -inkey "$key" \
    -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 > "$login"
  rm "$key"
  for value in $(python3 -c 'import json, sys; d = json.load(open(sys.argv[1])); print(d["password"], d["server"], d["server"].split("//")[1])' "$login"); do
    echo "::add-mask::$value"
  done ;;
results)
  [ ! -s "$login" ] || python3 "$here/scrub.py" "$login" "$2"
  rm -f "$login"
  # Small pictures: a log is no place for a hundred megabytes.
  find "$2" -name '*.png' | while read -r shot; do
    ffmpeg -nostdin -loglevel error -y -i "$shot" -vf scale=540:-2 -q:v 5 "${shot%.png}.jpg" && rm "$shot"
  done
  rm -rf "$2/private/maestro"
  tar czf - -C "$2" . | age -R "$here/results.pub" 2> /dev/null | openssl base64 > "$RUNNER_TEMP/results.txt"
  echo "results begin"
  # Slowly: a burst this size can lose its end.
  split -l 1000 "$RUNNER_TEMP/results.txt" "$RUNNER_TEMP/results-part-"
  for part in "$RUNNER_TEMP"/results-part-*; do cat "$part"; sleep 0.3; done
  echo "results end"
  sleep 10 ;;
esac
