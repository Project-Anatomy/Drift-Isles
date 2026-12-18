#!/usr/bin/env bash

# SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
#
# SPDX-License-Identifier: MIT OR CC0-1.0

set -euo pipefail
commits=$(git rev-list "${1:-HEAD}")
failed=0
for commit in $commits; do
  author=$(git show -s --format='%an <%ae>' "$commit")
  trailers=$(git show -s --format=%B "$commit" | git interpret-trailers --parse)
  if ! grep -Fxq "Signed-off-by: $author" <<< "$trailers"; then
    echo "Missing author DCO sign-off on $commit" >&2
    failed=1
  fi
done
exit "$failed"
