#!/usr/bin/env bash
# Moves secrets to and results from a test machine through a draft release, which only people who can push see:
#   exchange.sh login <name>      shows a one-off public key and waits for the sign-in, encrypted to it
#   exchange.sh results <folder>  leaves the folder there, encrypted to results.pub
# Nothing about the server or its library is printed: this repository's logs are public.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
api="repos/$GITHUB_REPOSITORY/releases"
login="$RUNNER_TEMP/login.json"

if [ "$1" = login ]; then
  umask 077
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$RUNNER_TEMP/key.pem" 2> /dev/null
  public=$(openssl pkey -in "$RUNNER_TEMP/key.pem" -pubout -outform DER | openssl base64 -A)
  id=$(gh api "$api" -F draft=true -f tag_name="walk-$GITHUB_RUN_ID-$2" -f name="walk $2" -f body="key: $public" --jq .id)
  echo "$id" > "$RUNNER_TEMP/release"
  for _ in $(seq 240); do
    body=$(gh api "$api/$id" --jq .body 2> /dev/null || true)
    case $body in sealed:*) break ;; esac
    sleep 15
  done
  printf %s "${body#sealed: }" | openssl base64 -d -A | openssl pkeyutl -decrypt -inkey "$RUNNER_TEMP/key.pem" \
    -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 > "$login"
  rm "$RUNNER_TEMP/key.pem"
  for value in $(python3 -c 'import json, sys; d = json.load(open(sys.argv[1])); print(d["password"], d["server"], d["server"].split("//")[1])' "$login"); do
    echo "::add-mask::$value"
  done
  gh api -X PATCH "$api/$id" -f body="signed in" > /dev/null
else
  python3 "$here/scrub.py" "$login" "$2"
  tar czf - -C "$2" . | age -R "$here/results.pub" -o "$RUNNER_TEMP/results.age"
  curl -fsS -X POST -H "Authorization: Bearer $GH_TOKEN" -H "Content-Type: application/octet-stream" \
    --data-binary @"$RUNNER_TEMP/results.age" -o /dev/null \
    "https://uploads.github.com/repos/$GITHUB_REPOSITORY/releases/$(cat "$RUNNER_TEMP/release")/assets?name=results.age"
  rm -f "$login"
fi
