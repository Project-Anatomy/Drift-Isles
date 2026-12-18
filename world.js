// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
//
// SPDX-License-Identifier: MIT OR CC0-1.0

import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const stone = 0x655762,
  wood = 0x874a2e,
  cream = 0xfff3cf,
  red = 0xef3823,
  ink = 0x233c48;
const matte = new T.MeshStandardMaterial({
  vertexColors: true,
  flatShading: true,
  roughness: 1,
});
let root, seed;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
}
function shape(parent, geo, c, x, y, z) {
  const color = new T.Color(c),
    colors = [];
  for (let i = 0; i < geo.attributes.position.count; i++) colors.push(...color);
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const m = new T.Mesh(geo, matte);
  m.castShadow = m.receiveShadow = true;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
function box(p, x, y, z, w, h, d, c) {
  return shape(p, new T.BoxGeometry(w, h, d), c, x, y, z);
}
function taper(p, x, y, z, a, b, h, c, n = 12) {
  return shape(p, new T.CylinderGeometry(a, b, h, n), c, x, y, z);
}
function rock(p, x, y, z, w, h, d, c, k = 0) {
  const m = shape(p, new T.DodecahedronGeometry(1, k), c, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
// Bake rigid details into a single draw call per moving part.
function bake(g) {
  g.updateWorldMatrix(true, true);
  const inverse = g.matrixWorld.clone().invert(),
    parts = [];
  g.traverse((m) => {
    if (!m.isMesh) return;
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    geo.deleteAttribute("uv");
    parts.push(
      geo.applyMatrix4(
        new T.Matrix4().multiplyMatrices(inverse, m.matrixWorld),
      ),
    );
  });
  g.clear();
  const m = new T.Mesh(mergeGeometries(parts), matte);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
}
function pine(x, z, s) {
  const p = group(root, x, 0, z);
  p.scale.setScalar(s);
  taper(p, 0, 0.48, 0, 0.08, 0.13, 1, wood, 7);
  const palette =
    random() < 0.5
      ? [0x116353, 0x188060, 0x38a262]
      : [0x125354, 0x167064, 0x23896a];
  palette.forEach((c, i) =>
    taper(p, 0, 0.94 + i * 0.44, 0, 0, 0.62 - i * 0.09, 1.22, c, 8),
  );
}
function house(x, z, s, angle) {
  const p = group(root, x, 0, z);
  p.scale.setScalar(s);
  p.rotation.y = angle;
  box(p, 0, 0.57, 0, 1.6, 1.2, 1.35, cream);
  box(p, 0, 1.12, 0, 1.1, 1.1, 1.34, cream).rotation.z = Math.PI / 4;
  for (const i of [-1, 1]) {
    box(p, i * 0.49, 1.41, 0, 1.44, 0.16, 1.7, red).rotation.z = -i * 0.72;
    box(p, i * 0.54, 0.66, 0.69, 0.31, 0.4, 0.05, ink);
    box(p, i * 0.54, 0.66, 0.73, 0.035, 0.4, 0.04, cream);
    box(p, i * 0.82, 0.63, 0, 0.05, 0.42, 0.46, ink);
  }
  box(p, 0, 0.43, 0.7, 0.43, 0.86, 0.08, wood);
  box(p, 0, 0.62, 0.75, 0.24, 0.24, 0.04, 0xffbb43);
  box(p, 0.56, 1.68, -0.33, 0.26, 0.92, 0.27, stone);
  box(p, 0.56, 2.14, -0.33, 0.33, 0.12, 0.34, ink);
}
function tower(p, mill) {
  const h = mill ? 3.15 : 4.2;
  for (let i = 0; i < 5; i++)
    taper(
      p,
      0,
      (h * (i + 0.5)) / 5,
      0,
      0.92 - (i + 1) * 0.085,
      0.92 - i * 0.085,
      h / 5,
      mill || i % 2 === 0 ? cream : red,
      24,
    );
  taper(p, 0, 0.14, 0, 0.96, 1, 0.3, stone, 24);
  box(p, 0, 0.58, 0.89, 0.46, 1.15, 0.12, wood);
  box(p, 0, 0.67, 0.96, 0.25, 0.33, 0.06, ink);
  for (let i = 1; i <= 3; i++) {
    const a = group(p);
    a.rotation.y = i % 2 ? -0.78 : 0.36;
    box(a, 0, (i * h) / 4, 0.92 - i * 0.105, 0.21, 0.39, 0.07, ink);
  }
  if (mill) {
    taper(p, 0, h + 0.46, 0, 0, 1.03, 1.25, red);
    return;
  }
  taper(p, 0, h, 0, 0.99, 0.62, 0.24, ink, 24);
  taper(p, 0, h + 0.16, 0, 0.98, 0.98, 0.09, ink, 24);
  taper(p, 0, h + 0.77, 0, 0.53, 0.53, 1.17, 0xffbe40);
  for (let i = 0; i < 16; i++) {
    const a = group(p, 0, h, 0);
    a.rotation.y = (i * Math.PI) / 8;
    taper(a, 0, 0.47, 0.9, 0.026, 0.026, 0.59, ink, 5);
    if (i % 2 === 0) taper(a, 0, 0.79, 0.54, 0.044, 0.044, 1.2, ink, 6);
  }
  for (const y of [0.42, 0.76])
    shape(
      p,
      new T.TorusGeometry(0.902, 0.035, 5, 32),
      ink,
      0,
      h + y,
      0,
    ).rotation.x = Math.PI / 2;
  taper(p, 0, h + 1.32, 0, 0.76, 0.76, 0.14, ink, 24);
  taper(p, 0, h + 1.68, 0, 0.12, 0.84, 0.64, red, 24);
  taper(p, 0, h + 2.13, 0, 0.028, 0.06, 0.4, ink);
  rock(p, 0, h + 2.36, 0, 0.09, 0.09, 0.09, 0xffce59);
}
export function island(id) {
  seed = 239 + id * 490;
  const scene = new T.Group();
  root = group(scene);
  const turf = [0x98ce48, 0xc8d34e, 0xbacfd6][id];
  for (let i = 0; i < 23; i++) {
    const a = (i * 2 * Math.PI) / 23,
      x = Math.cos(a),
      z = Math.sin(a),
      r = 3.38 + random() * 0.38;
    const h = 1 + random() * 1.3;
    const m = taper(
      root,
      r * x,
      -h / 2 - 0.23,
      r * z,
      0.88,
      0.42,
      h,
      [stone, 0x806b67, 0x514959, 0x926f5c][i % 4],
      6,
    );
    m.rotation.z = -x * 0.29;
    m.rotation.x = z * 0.29;
    rock(root, x * r, -0.32, z * r, 0.94, 0.48, 0.93, turf);
  }
  for (let i = 0; i < 28; i++) {
    const a = i * 2.4,
      r = random() * 2.9;
    rock(
      root,
      Math.sin(a) * r,
      -2.38 + r * 0.34,
      Math.cos(a) * r,
      1.39,
      1.27 + random() * 0.2,
      1.42,
      [stone, 0x514754, 0x736163][i % 3],
    );
  }
  taper(root, 0, -0.2, 0, 3.91, 4, 0.53, turf, 36);
  const p = group(root, -0.52, 0.05, -0.42);
  p.rotation.y = -0.32;
  if (id < 2) tower(p, id);
  else {
    taper(p, 0, 1.4, 0, 1.42, 1.6, 2.8, cream, 24);
    for (let i = 0; i < 14; i++) {
      const a = group(p);
      a.rotation.y = i * 0.449;
      box(a, 0, 1.7, 1.48, 0.26, 1, 0.12, ink);
    }
    taper(p, 0, 2.8, 0, 1.68, 1.68, 0.28, wood, 24);
    rock(p, 0, 2.9, 0, 1.54, 1.62, 1.54, 0x267c88, 2);
  }
  house(1.41, 0.92, 0.89, 0.48);
  for (const [x, z, s] of [
    [-3, 0.2, 0.86],
    [-2.25, -1, 1.35],
    [-1.92, 0.68, 0.76],
    [-3.34, 1.18, 0.55],
    [2.72, -0.89, 1.25],
    [3.08, 0.46, 0.7],
    [1.68, -1.91, 0.92],
    [0.72, -2.63, 1.19],
    [2.63, 1.77, 0.47],
    [-2.43, 2.17, 0.44],
  ])
    pine(x, z, s * (id === 1 ? 0.7 : 1));
  for (let i = 0; i < 32; i++) {
    const z = 0.5 + i * 0.113,
      x = -0.81 + Math.sin(i * 0.17) * 0.4;
    rock(root, x, 0.068, z, 0.52 + random() * 0.14, 0.048, 0.3, 0xf5ce83);
    if (i < 17)
      rock(root, x + i * 0.121, 0.075, 1.95, 0.29, 0.04, 0.35, 0xf5ce83);
  }
  for (let i = 0; i < 8; i++) {
    const a = 0.04 + i * 0.19,
      x = 3.54 * Math.sin(a),
      z = 3.54 * Math.cos(a);
    box(root, x, 0.35, z, 0.12, 0.63, 0.12, wood);
    if (i < 7)
      for (const y of [0.26, 0.52])
        box(
          root,
          3.52 * Math.sin(a + 0.095),
          y,
          3.52 * Math.cos(a + 0.095),
          0.7,
          0.08,
          0.075,
          0xb87941,
        ).rotation.y = a + 0.095;
  }
  for (let i = 0; i < 280; i++) {
    const a = random() * 6.28,
      r = 1.38 + random() * 2.51,
      x = r * Math.cos(a),
      z = r * Math.sin(a);
    if (
      (z > 0 && x > -1.88 && x < 0.12) ||
      (z > 1.6 && z < 2.35 && x < 1.7 && x > 0)
    )
      continue;
    if (i < 30) {
      const s = 0.1 + random() * 0.38;
      rock(root, x, 0.14, z, s, s * 0.82, s * 0.91, 0x928d83);
    } else if (i < 110 || id === 1) {
      taper(root, x, 0.21, z, 0.014, 0.019, 0.27, 0x478442, 4);
      rock(
        root,
        x,
        0.35,
        z,
        0.077,
        0.066,
        0.078,
        [0xfff9da, 0xffb619, 0xff5329, 0xfff9da][i % 4],
      );
    } else
      taper(
        root,
        x,
        0.14,
        z,
        0,
        0.058,
        0.12 + random() * 0.22,
        0x639d32,
        4,
      ).rotation.z = random() - 0.5;
  }
  bake(root);
  const rotor = group(
    scene,
    -0.52,
    id === 1 ? 3.09 : id === 2 ? 3.8 : 5.05,
    -0.42,
  );
  if (id === 1) {
    rotor.position.z = 0.68;
    for (let i = 0; i < 4; i++) {
      const arm = group(rotor);
      arm.rotation.z = i * 1.571;
      box(arm, 0, 1.29, 0, 0.1, 2.58, 0.12, wood);
      box(arm, 0.24, 1.55, 0, 0.42, 1.84, 0.075, cream);
      for (let j = 0; j < 6; j++)
        box(arm, 0.24, 0.68 + j * 0.35, 0.05, 0.45, 0.04, 0.04, wood);
    }
    rock(rotor, 0, 0, 0.05, 0.27, 0.27, 0.27, red);
  } else if (id === 2) {
    const scope = group(rotor);
    scope.rotation.x = -0.98;
    taper(scope, 0, 1.58, 0, 0.44, 0.28, 2.7, ink);
    taper(scope, 0, 2.9, 0, 0.49, 0.49, 0.28, 0xffb73d);
    taper(scope, 0, 3.05, 0, 0.4, 0.4, 0.05, 0x76d2df);
  } else box(rotor, 0, 0.02, 0.54, 0.3, 0.66, 0.06, 0xfff7b0);
  bake(rotor);
  return { scene, rotor };
}
export function cloud() {
  const g = new T.Group();
  for (let i = -2; i <= 2; i++)
    rock(
      g,
      i * 0.72,
      (2 - Math.abs(i)) * 0.15,
      0,
      0.94,
      0.37 + (2 - Math.abs(i)) * 0.21,
      0.9,
      0xffffff,
      1,
    );
  bake(g);
  g.children[0].material = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: false,
  });
  return g;
}
