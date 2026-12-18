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

## Release signatures

The publishing workflow signs the OCI index and both Linux manifests using Cosign and GitHub Actions OIDC. It generates a Syft SPDX SBOM from the release lockfile and both server binaries. The SLSA v1 provenance records the source, base images, build workflow, run, and platform digests. Both documents are signed attestations on the index and are also attached as JSON release assets.

The first signed version, v1.1.0, was built before signing was enabled. Dispatching that version signs the pinned original index from run 50358221721 without rebuilding it. For other releases the digest comes directly from the publication job.

## OCI vulnerability policy

Before pushing to GHCR, the release workflow scans both tested OCI archives with Trivy. It also scans the production npm lockfile because the browser assets are bundled. The workflow uploads all severities to [GitHub Security](https://github.com/Project-Anatomy/Drift-Isles/security/code-scanning) under separate Linux AMD64 and ARM64 categories before evaluating the gate.

A HIGH or CRITICAL vulnerability on either platform blocks the entire image publication, including when no fix is available. Scan errors, missing inventories, and failed SARIF uploads also block publication. The GitHub release that triggered the workflow remains available.

To rescan a published release without pushing or signing images, run `gh workflow run ghcr.yml --ref main -f tag=v1.1.0 -f scan_only=true` with the desired release tag.

## Daily vulnerability monitoring

[Daily Trivy audit](https://github.com/Project-Anatomy/Drift-Isles/actions/workflows/daily-trivy.yml) runs at 00:37 UTC daily and can be started manually on main. It resolves GHCR tags to unique Linux AMD64 and ARM64 manifests, skips signature metadata, and scans production npm dependencies at the recorded source revisions. Complete reports appear in GitHub Security under `trivy-published-images`.

A new HIGH or CRITICAL finding opens one issue per advisory ID, package type, and package name. The first report lists affected versions and architectures. The workflow checks both open and closed bot issues before filing. Keep the hidden marker in the issue body when editing it. After a complete scan, the workflow closes the issue only if the finding is absent from every scanned image and lockfile. A severity downgrade alone does not close it. An incomplete scan never closes issues. If a closed finding appears at HIGH or CRITICAL severity, the workflow reopens the original issue, including one closed manually. It preserves the issue number, description, and discussion.

The bot applies `security` and `trivy` and uses the highest severity found across published images. It synchronizes the title, generated description section, and either `HIGH` or `CRITICAL` after complete scans. Below HIGH it removes both severity labels. Keep manual notes outside the generated status block. Other labels are preserved.

## Continuous integration

Codacy runs as an installed GitHub app on pull requests. The project checks require REUSE linting before the build. The security and coverage workflow runs actionlint, zizmor, and CodeQL for JavaScript, Go, and GitHub Actions. Codecov receives LCOV coverage for the Trivy automation tests under the `trivy-automation` flag.

### Merge requirements

Every pull request to main runs the project checks, both native OCI builds and Trivy scans, CodeQL, Codacy, workflow linters, and coverage checks. Publication, signing, and the scheduled audit run outside the pull request checks.

Codecov requires at least 90% project line coverage for the `trivy-automation` flag with no allowed shortfall. The Codecov Trivy 90% job checks the exact commit and fails if the report is missing. The build enforces the same threshold independently. To run the coverage check locally, use Node.js 24 or newer.

```sh
node --experimental-test-coverage --test-coverage-lines=90 \
  --test-coverage-include='scripts/daily-trivy.js' --test scripts/daily-trivy.test.js
```

The tests use temporary workspaces and simulate the registry, Trivy, Git, and GitHub CLI commands. They never need write access to the repository.
