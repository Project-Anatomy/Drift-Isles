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
