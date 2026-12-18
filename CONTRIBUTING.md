<!--
SPDX-FileCopyrightText: 2026 Drift Isles' Contributors

SPDX-License-Identifier: MIT OR CC0-1.0
-->

# Contributing to Drift Isles

Use US English for code, documentation, and the interface. Submit changes through a pull request to main.

## Developer Certificate of Origin

Read the [Developer Certificate of Origin 1.1](https://developercertificate.org/). If you can certify your contribution, use `git commit -s` on every commit. The Signed-off-by trailer must match the commit author's name and email. Your Git identity will be public. Never sign on behalf of someone else.

To fix your own most recent commit, use `git commit --amend --no-edit -s`. Use a linear branch without merge commits.

## SPDX and REUSE

License original contributions under `MIT OR CC0-1.0`. Add SPDX copyright and license headers to each new file using the existing source files as examples. List files that cannot contain comments explicitly in REUSE.toml. Preserve existing attribution and all third-party terms.

Install the REUSE CLI with `pipx install reuse==6.3.0`. Run `npm ci` and `npm run check` before submitting. To verify the sign-offs on your branch, run `bash scripts/check-dco.sh origin/main..HEAD` after fetching the latest main branch.

## Releases

Use annotated semantic version tags such as `v1.0.0`. Match the package version to the tag and publish a GitHub release only after the checks pass. Never move a published version tag.

Publishing a GitHub release triggers the **Publish OCI image** workflow. Both native platforms must pass the rootless smoke test before the workflow publishes a single GHCR index with both version tags (for example, `v1.1.0` and `1.1.0`). Only the latest stable GitHub release updates `latest`. To publish an existing release, run the workflow from main with its exact release tag.
