// SPDX-FileCopyrightText: 2026 Drift Isles' Contributors
//
// SPDX-License-Identifier: MIT OR CC0-1.0

import * as T from "three";
import {
  createIcons,
  BookOpen,
  VolumeX,
  Volume2,
  Maximize,
  ArrowLeft,
  ArrowRight,
  Rotate3d,
  Minus,
  Plus,
  Scan,
  X,
  Sun,
  Sunset,
  Moon,
  Check,
} from "lucide";
import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/dm-serif-display/latin-400.css";
import "./style.css";
import { island, cloud } from "./world.js";

const atlas = [
  [
    "Beacon Bay",
    "A lone lighthouse keeps watch over a quiet sea of clouds.",
    [
      "The lantern room",
      "The keeper polishes the glass each morning with a scrap of sailcloth. On clear nights, a pilot can spot the light from three islands away.",
    ],
    [
      "The red cottage",
      "Seven pairs of boots line the porch. The keeper lives alone, but the mail crews always leave a dry pair here.",
    ],
  ],
  [
    "Clover Hill",
    "A windmill turns above a meadow of wildflowers and winding paths.",
    [
      "Canvas sails",
      "Every April, the miller stitches a new patch onto each sail. The oldest patches still carry the blue stripes of a retired airship.",
    ],
    [
      "The bakehouse",
      "The first loaf goes to the courier. By the time the bread reaches Beacon Bay, the crust is still warm.",
    ],
  ],
  [
    "Frost Peak",
    "Above the last pine trees, a brass telescope follows the stars.",
    [
      "The observatory",
      "A hand-drawn star chart covers the dome inside. Each winter, the astronomer adds a single silver dot for the first comet of the season.",
    ],
    [
      "The warming hut",
      "A kettle sits on the stove beside a log of cloud heights. The last entry reads “Fog up to the windowsills again.”",
    ],
  ],
];
const $ = (q) => document.querySelector(q);
const icons = () =>
  createIcons({
    icons: {
      BookOpen,
      VolumeX,
      Volume2,
      Maximize,
      ArrowLeft,
      ArrowRight,
      Rotate3d,
      Minus,
      Plus,
      Scan,
      X,
      Sun,
      Sunset,
      Moon,
      Check,
    },
  });
let found = new Set();
try {
  found = new Set(JSON.parse(localStorage.driftNotes || "[]"));
} catch {}
let id = 0,
  mode = 0,
  yaw = 0,
  pitch = 0.32,
  zoom = 1,
  drag,
  scale,
  w,
  h,
  mobile;
const renderer = new T.WebGLRenderer({
  canvas: $("canvas"),
  alpha: true,
  antialias: true,
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(),
  cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
const hemi = new T.HemisphereLight(0xfffaff, 0xffd8c9, 1.6);
const sun = new T.DirectionalLight(0xfff2d2, 2.25);
sun.position.set(-7, 12, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
sun.shadow.normalBias = 0.018;
const lamp = new T.PointLight(0xffa333, 0, 5);
scene.add(hemi, sun, lamp);
const worlds = atlas.map((_, i) => island(i));
const beamGeometry = new T.CylinderGeometry(0.22, 1, 5, 32, 1, true);
const beam = new T.Mesh(
  beamGeometry,
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `varying float strength;
 void main(){
 strength=uv.y;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `varying float strength;
 void main(){gl_FragColor=vec4(1.,.85,.44,.23*strength*strength);}`,
  }),
);
beam.rotation.x = -Math.PI / 2;
beam.position.z = 3;
worlds[0].rotor.add(beam);
const clouds = [
  [0.014, 0.21, 0.6],
  [0.38, 0.16, 0.35],
  [0.97, 0.32, 0.85],
  [0.4, 0.74, 0.57],
  [0.86, 0.84, 0.47],
  [0.12, 0.87, 0.9],
  [0.93, 0.57, 0.32],
].map(([x, y, s]) => {
  const mesh = cloud();
  scene.add(mesh);
  return { mesh, x, y, s };
});
const stars = new T.BufferGeometry();
stars.setAttribute(
  "position",
  new T.Float32BufferAttribute(
    Array.from({ length: 2100 }, () => Math.random() * 60 - 30),
    3,
  ),
);
const sky = new T.Points(
  stars,
  new T.PointsMaterial({ size: 0.044, color: 0xffffff }),
);
scene.add(sky);
const gulls = Array.from({ length: 5 }, () => {
  const bird = new T.Group();
  for (const sign of [-1, 1]) {
    const geo = new T.BufferGeometry();
    geo.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [
          0,
          0,
          0,
          sign * 0.26,
          0.17,
          0,
          sign * 0.55,
          0.09,
          0,
          0,
          0,
          0,
          sign * 0.26,
          0.1,
          0,
          sign * 0.26,
          0.17,
          0,
        ],
        3,
      ),
    );
    bird.add(
      new T.Mesh(
        geo,
        new T.MeshBasicMaterial({ color: 0x264752, side: T.DoubleSide }),
      ),
    );
  }
  scene.add(bird);
  return bird;
});
function resize() {
  w = innerWidth;
  h = innerHeight;
  mobile = w <= 760 && h > w;
  scale = mobile ? Math.min(w / 10.7, h / 23) : Math.min(w / 18.3, h / 14.8);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h);
}
window.onresize = resize;
resize();
function reset() {
  yaw = 0;
  pitch = 0.32;
  zoom = 1;
}
function show(i) {
  renderer.shadowMap.needsUpdate = true;
  scene.remove(worlds[id].scene);
  id = (i + 3) % 3;
  scene.add(worlds[id].scene);
  reset();
  $("#number").textContent = "Island 0" + (id + 1);
  $("h1").innerHTML = atlas[id][0].replace(" ", " <br>");
  $("#intro").textContent = atlas[id][1];
  $("#steps").innerHTML = atlas
    .map((_, j) => '<i class="' + (j === id ? "active" : "") + '"></i>')
    .join("");
  pins();
}
function pins() {
  $("#count").textContent = found.size + "/6";
  $("#pins").replaceChildren();
  for (let j = 0; j < 2; j++) {
    const b = document.createElement("button");
    b.ariaLabel = atlas[id][j + 2][0];
    b.innerHTML =
      '<i data-lucide="' +
      (found.has(id * 2 + j) ? "check" : "plus") +
      '"></i>';
    b.onclick = () => note(id * 2 + j);
    $("#pins").append(b);
  }
  icons();
}
function note(key) {
  found.add(key);
  try {
    localStorage.driftNotes = JSON.stringify([...found]);
  } catch {}
  const site = atlas[Math.floor(key / 2)],
    [name, story] = site[(key % 2) + 2];
  $("article").innerHTML =
    "<small>" +
    site[0] +
    "</small><h2>" +
    name +
    "</h2><p>" +
    story +
    "</p><button>View field notes →</button>";
  $("article button").onclick = journal;
  pins();
  $("dialog").showModal();
}
function journal() {
  $("article").innerHTML =
    "<small>" +
    found.size +
    " of 6 discovered</small><h2>Field notes</h2><p>Select the markers on each island to collect its stories.</p>";
  for (let i = 0; i < 6; i++) {
    const site = atlas[Math.floor(i / 2)],
      b = document.createElement("button");
    b.textContent =
      site[0] + " · " + (found.has(i) ? site[(i % 2) + 2][0] : "Undiscovered");
    b.disabled = !found.has(i);
    b.onclick = () => note(i);
    $("article").append(b);
  }
  $("dialog").showModal();
}
$("#journal").onclick = journal;
$("#close").onclick = () => $("dialog").close();
$("#prev").onclick = () => show(id - 1);
$("#next").onclick = () => show(id + 1);
$("#full").onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen();
if (!document.fullscreenEnabled) $("#full").hidden = true;
function light(i) {
  renderer.shadowMap.needsUpdate = true;
  beam.visible = i !== 0;
  mode = i;
  sky.visible = i === 2;
  hemi.color.set([0xfffaff, 0xffc9cb, 0x83aaff][i]);
  hemi.intensity = [1.6, 1.35, 0.77][i];
  sun.color.set([0xfff2d2, 0xff994f, 0x9ecbff][i]);
  sun.intensity = [2.25, 2.65, 1.12][i];
  sun.position.y = [12, 4, 8][i];
  $("#time").replaceChildren();
  ["Day", "Sunset", "Night"].forEach((name, j) => {
    const b = document.createElement("button");
    b.ariaLabel = name;
    b.innerHTML = '<i data-lucide="' + ["sun", "sunset", "moon"][j] + '"></i>';
    if (i === j) {
      document.body.dataset.time = name;
      b.className = "active";
      b.append(name);
    }
    b.onclick = () => light(j);
    $("#time").append(b);
  });
  icons();
}
function magnify(f) {
  zoom = T.MathUtils.clamp(zoom * f, 0.68, 2.1);
}
$("#out").onclick = () => magnify(0.84);
$("#in").onclick = () => magnify(1 / 0.84);
$("#reset").onclick = reset;
const canvas = $("canvas");
canvas.onwheel = (e) => {
  e.preventDefault();
  magnify(Math.exp(-e.deltaY * 0.001));
};
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = e;
};
canvas.onlostpointercapture = () => (drag = null);
canvas.onpointermove = (e) => {
  if (!drag) return;
  yaw += (e.clientX - drag.clientX) * 0.009;
  pitch = T.MathUtils.clamp(
    pitch + (e.clientY - drag.clientY) * 0.005,
    0.05,
    1.12,
  );
  drag = e;
};
window.onkeydown = (e) => {
  if ($("dialog").open) return;
  if (e.key === "ArrowLeft") show(id - 1);
  if (e.key === "ArrowRight") show(id + 1);
  if (e.key === "Home") reset();
};
let audio;
$("#audio").onclick = async () => {
  if (!audio) {
    audio = new AudioContext();
    const buffer = audio.createBuffer(
      1,
      audio.sampleRate * 6,
      audio.sampleRate,
    );
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = audio.createBufferSource(),
      filter = audio.createBiquadFilter(),
      gain = audio.createGain();
    noise.buffer = buffer;
    noise.loop = true;
    filter.frequency.value = 580;
    gain.gain.value = 0.16;
    noise.connect(filter).connect(gain).connect(audio.destination);
    noise.start();
    const wave = audio.createOscillator(),
      depth = audio.createGain();
    wave.frequency.value = 0.123;
    depth.gain.value = 280;
    wave.connect(depth).connect(filter.frequency);
    wave.start();
  } else if (audio.state === "running") await audio.suspend();
  else await audio.resume();
  const on = audio.state === "running";
  $("#audio").ariaPressed = String(on);
  $("#audio").innerHTML =
    '<i data-lucide="volume-' + (on ? "2" : "x") + '"></i>';
  icons();
};
show(0);
light(0);
function frame(ms) {
  const t = ms * 0.001,
    unit = scale * zoom;
  const { scene: land, rotor } = worlds[id];
  if (land.rotation.y !== yaw) renderer.shadowMap.needsUpdate = true;
  land.rotation.y = yaw;
  if (id === 1) rotor.rotation.z = t * 0.45;
  else rotor.rotation.y = id === 0 ? t * 1.65 : Math.sin(t * 0.32) * 0.95 + 0.6;
  lamp.position.set(1, 1.4, 2).applyAxisAngle(new T.Vector3(0, 1, 0), yaw);
  lamp.intensity = [0, 2, 6][mode];
  const cx = mobile ? 0.5 : 0.655,
    cy = mobile ? 0.552 : 0.51;
  cam.left = (-w * cx) / unit;
  cam.right = (w * (1 - cx)) / unit;
  cam.top = (h * cy) / unit;
  cam.bottom = (-h * (1 - cy)) / unit;
  cam.position.set(0, 25 * Math.sin(pitch) + 1, 25 * Math.cos(pitch));
  cam.lookAt(0, 1, 0);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  function place(m, x, y, d) {
    m.position
      .set(((x - cx) * w) / unit, ((cy - y) * h) / unit, -d)
      .applyMatrix4(cam.matrixWorld);
    m.quaternion.copy(cam.quaternion);
  }
  clouds.forEach(({ mesh, x, y, s }, i) => {
    place(mesh, x + 0.025 * Math.sin(t * 0.14 + i), y, 39);
    mesh.scale.setScalar(s / zoom);
    mesh.children[0].material.color.set([0xf3fcff, 0xffdfcc, 0x405881][mode]);
    mesh.visible = !mobile || y > 0.25;
  });
  gulls.forEach((m, i) => {
    const a = t * 0.24 + i * 0.64;
    place(
      m,
      cx + (Math.cos(a) * 4.65 * scale) / w,
      cy - ((3.35 + Math.sin(a * 2 + i) * 0.74) * scale) / h,
      33,
    );
    m.scale.setScalar((0.41 + i * 0.044) / zoom);
    m.rotateZ(Math.cos(a) * 0.26);
    m.children.forEach(
      (wing, j) =>
        (wing.rotation.z = (j ? 1 : -1) * Math.sin(t * 4 + i) * 0.25),
    );
  });
  const points = [
    [-0.51, id === 0 ? 5.38 : 3.84, 0.16],
    [1.55, 1.88, 1.18],
  ];
  Array.from($("#pins").children).forEach((b, i) => {
    const v = land.localToWorld(new T.Vector3(...points[i])).project(cam);
    b.style.left = ((1 + v.x) * w) / 2 + "px";
    b.style.top = ((1 - v.y) * h) / 2 + "px";
  });
  if (id !== 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, cam);
}
renderer.setAnimationLoop(frame);
