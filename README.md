<!--
SPDX-FileCopyrightText: 2026 Drift Isles' Contributors

SPDX-License-Identifier: MIT OR CC0-1.0
-->

# Drift Isles

Explore three floating islands in a real-time Three.js atlas. Visit the lighthouse at Beacon Bay, watch the canvas sails turn on Clover Hill, and follow the telescope at Frost Peak. Each island has two stories to discover.

## Run locally

Use Node.js 22.12 or later and a browser with WebGL 2 support.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Run `npm run build` to create a static production build in `dist/` and `npm run preview` to inspect it.

## Run with rootless Podman

Use a Linux account configured for rootless Podman. Run these commands as your regular user. The first command should print `true`.

```sh
podman info --format '{{.Host.Security.Rootless}}'
podman pull ghcr.io/project-anatomy/drift-isles:latest
podman run --rm --read-only --read-only-tmpfs=false --cap-drop=all \
  --security-opt=no-new-privileges -p 127.0.0.1:8080:8080 \
  ghcr.io/project-anatomy/drift-isles:latest
```

Open http://127.0.0.1:8080 and press Ctrl+C in the terminal to stop. The container serves static assets on port 8080 and returns HTTP 204 at `/healthz`. WebGL runs in your browser. The server runs as UID and GID 65532, refuses UID 0, and needs no writable volumes or GPU access.

The [GHCR image](https://github.com/orgs/Project-Anatomy/packages/container/package/drift-isles) supports Linux AMD64 and ARM64. Podman selects the matching image automatically. Replace `latest` with a release tag such as `v1.1.0` to select a specific version.

To build from source, run `podman build --format oci -t localhost/drift-isles:dev .` and use `localhost/drift-isles:dev` in the run command.

Run `bash scripts/test-oci.sh` to build and test locally. To test a loaded image, pass its local name as the first argument.

## Explore

- Drag horizontally to rotate the island and vertically to tilt the camera.
- Scroll or use the zoom buttons to inspect details. Press Home to reset the view.
- Use the left and right arrow keys or the on-screen arrows to switch islands.
- Select a plus marker to unlock a story. Field notes keeps your discoveries in this browser's local storage. If storage is blocked, notes last until you reload.
- Switch between daylight, sunset, and night. Turn on sound to hear synthesized wind.

## Implementation

`world.js` builds seeded terrain, vegetation, buildings, and moving assemblies directly from Three.js geometry. Static geometry is merged per assembly to reduce draw calls. `main.js` handles lighting, animation, camera controls, projection of world coordinates into interactive markers, audio, and discovery state. The interface uses US English (en-US), DM Sans, DM Serif Display, and Lucide icons.

## Project credit

As credited by the project owner, Drift Isles was written with GPT-6.3 Astra.

## License and contributions

Copyright © 2026 Drift Isles' Contributors.

Choose either [MIT](LICENSES/MIT.txt) or [CC0 1.0 Universal](LICENSES/CC0-1.0.txt). The SPDX expression is `MIT OR CC0-1.0`. Dependencies retain their own licenses.

All contributions require SPDX metadata, REUSE compliance, and a DCO sign-off on every commit. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## Verify a container release

Use Cosign 3 and Bash to verify the index and its signed attestations. This example pins the original v1.1.0 index. For a different release, substitute its digest and use the matching workflow identity. Published releases use `refs/tags/vX.Y.Z`. Manual publication from the protected branch uses `refs/heads/main`.

```bash
ref=ghcr.io/project-anatomy/drift-isles@sha256:45686bec4bab75e2bfe19af604eecac8348a544d50e2c781d6c885d98918afbd
trust=(--certificate-identity https://github.com/Project-Anatomy/Drift-Isles/.github/workflows/ghcr.yml@refs/heads/main
       --certificate-oidc-issuer https://token.actions.githubusercontent.com)
cosign verify "${trust[@]}" "$ref"
cosign verify-attestation "${trust[@]}" --type spdxjson "$ref"
cosign verify-attestation "${trust[@]}" --type slsaprovenance1 "$ref"
```

Each [release](https://github.com/Project-Anatomy/Drift-Isles/releases) starting with v1.1.0 includes the SBOM and provenance as downloadable JSON. Use the signed attestations above to verify their contents.
