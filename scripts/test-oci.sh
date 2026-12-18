#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
# SPDX-License-Identifier: MIT OR CC0-1.0

set -euo pipefail
if [[ $(podman info --format '{{.Host.Security.Rootless}}') != true ]]; then
  echo "Run this test with rootless Podman." >&2
  exit 1
fi
image=${1:-localhost/drift-isles:test}
if [[ $# == 0 ]]; then
  podman build --format oci --tag "$image" .
fi
[[ $(podman image inspect --format '{{.Config.User}}' "$image") == 65532:65532 ]]
cid=$(podman run --detach --read-only --read-only-tmpfs=false --cap-drop=all \
  --security-opt=no-new-privileges --publish 127.0.0.1::8080 "$image")
trap 'podman rm --force "$cid" >/dev/null' EXIT
base="http://$(podman port "$cid" 8080/tcp)"
status=$(curl -fsS --retry 5 --retry-connrefused -o /dev/null -w '%{http_code}' "$base/healthz")
[[ $status == 204 ]]
html=$(curl -fsS "$base/")
grep -q 'Drift Isles' <<< "$html"
for ext in js css; do
  path=$(grep -oE "/assets/[A-Za-z0-9_-]+[.]$ext" <<< "$html")
  mime=$(curl -fsS -o /dev/null -w '%{content_type}' "$base$path")
  case "$ext:$mime" in
    js:text/javascript*|js:application/javascript*|css:text/css*) ;;
    *) echo "Unexpected MIME type for $path ($mime)" >&2; exit 1 ;;
  esac
done
[[ $(curl -sS -o /dev/null -w '%{http_code}' "$base/server") == 404 ]]
echo "Rootless OCI smoke test passed."
