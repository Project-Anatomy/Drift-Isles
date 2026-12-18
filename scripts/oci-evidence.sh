#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
# SPDX-License-Identifier: MIT OR CC0-1.0

# Collect evidence without executing code from the release or its images.
set -euo pipefail
: "${IMAGE:?}" "${TAG:?}" "${DIGEST:?}" "${BUILD_RUN:?}" "${BUILD_SHA:?}" "${GITHUB_REPOSITORY:?}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
source_sha=$(git rev-parse "refs/tags/$TAG^{commit}")
repo="https://github.com/$GITHUB_REPOSITORY"
mkdir "$work/site"
git show "$source_sha:package-lock.json" > "$work/site/package-lock.json"
git show "$source_sha:package.json" > "$work/site/package.json"
git show "$source_sha:Containerfile" > "$work/Containerfile"
skopeo inspect --raw "docker://$IMAGE@$DIGEST" > "$work/index.json"
echo "${DIGEST#sha256:}  $work/index.json" | sha256sum -c -
jq -e '[.manifests[].platform | .os + "/" + .architecture] | sort == ["linux/amd64","linux/arm64"]' "$work/index.json"

for arch in amd64 arm64; do
  digest=$(jq -r --arg a "$arch" '.manifests[] | select(.platform.architecture==$a).digest' "$work/index.json")
  ref="$IMAGE@$digest"
  podman pull --platform "linux/$arch" "$ref"
  podman image inspect "$ref" | jq -e --arg rev "$source_sha" --arg arch "$arch" '
    .[0] | .Architecture == $arch and .Config.Labels["org.opencontainers.image.revision"] == $rev'
  id=$(podman create --platform "linux/$arch" "$ref")
  podman cp "$id:/server" "$work/site/server-$arch"
  podman rm "$id"
done
syft scan "dir:$work/site" --source-name drift-isles --source-version "$TAG" \
  -o spdx-json=drift-isles.spdx.json
jq -e '[.packages[].name] | index("three") != null' drift-isles.spdx.json

# Record the original build run, even when adding evidence after publication.
jq -n --arg repo "$repo" --arg tag "$TAG" --arg sha "$source_sha" \
  --arg run "$BUILD_RUN" --arg workflow "$BUILD_SHA" --arg image "$IMAGE" \
  --slurpfile index "$work/index.json" --rawfile recipe "$work/Containerfile" '
  {
    buildDefinition: {
      buildType: ($repo + "/blob/" + $workflow + "/.github/workflows/ghcr.yml"),
      externalParameters: {repository: $repo, ref: ("refs/tags/" + $tag), containerfile: "Containerfile"},
      resolvedDependencies: (
        [{uri: ("git+" + $repo + "@refs/tags/" + $tag), digest: {gitCommit: $sha}}] +
        [$recipe | split("\n")[] | capture("^FROM (?<name>[^ ]+)@sha256:(?<hash>[0-9a-f]{64})") |
          {uri: ("oci://" + .name), digest: {sha256: .hash}}]
      )
    },
    runDetails: {
      builder: {id: ($repo + "/.github/workflows/ghcr.yml@" + $workflow)},
      metadata: {invocationId: ($repo + "/actions/runs/" + $run)},
      byproducts: [$index[0].manifests[] | {
        name: (.platform.os + "/" + .platform.architecture),
        uri: ("oci://" + $image + "@" + .digest),
        digest: {sha256: (.digest | sub("^sha256:"; ""))}
      }]
    }
  }' > drift-isles.provenance.json
