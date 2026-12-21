/* =========================================
   PHATARIAN — tests/lighting.test.mjs
   Chạy:  node --test tests/
   (cần `npm i three@0.178.0` để import three/webgpu)
========================================= */

import test from "node:test";
import assert from "node:assert/strict";

import * as THREE from "three/webgpu";

import {
  blenderToThreeVector,
  blenderToThreeQuaternion,
  emissionDirection,
  rotateVector,
  convertEnergy,
  convertSpotCone,
  convertLight,
  areaGeometry,
  illuminanceAt,
  quaternionFromEmission
} from "../js/lighting/LightConverter.js";

import {
  resolveColorManagement,
  exposureToThree,
  ColorManagement
} from "../js/lighting/ColorManagement.js";

import {
  createLight,
  createLightingGroup,
  LightingRig
} from "../js/lighting/LightFactory.js";

import {
  fetchLightingJSON,
  validateEntry,
  validateLightingJSON,
  LightingLoader
} from "../js/lighting/LightingLoader.js";

import { ShadowManager } from "../js/lighting/ShadowManager.js";
import { LightingFallback } from "../js/lighting/LightingFallback.js";

globalThis.matchMedia ??= () => ({ matches: false });

const near = (a, b, eps = 1e-9, msg) =>
  assert.ok(
    Math.abs(a - b) <= eps,
    msg ?? `${a} ≉ ${b} (eps ${eps})`
  );

const nearVec = (a, b, eps = 1e-9) =>
  a.forEach((v, i) => near(v, b[i], eps, `[${i}] ${a} ≉ ${b}`));

/* Quaternion ngẫu nhiên có seed (xác định) */
function rng(seed) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

function randomQuaternion(rand) {
  const q = [rand() - .5, rand() - .5, rand() - .5, rand() - .5];
  const l = Math.hypot(...q);
  return q.map(v => v / l);
}


/* =========================================
   LT03 — COORDINATE CONVERSION
========================================= */

test("C = Rx(-90°): (x,y,z) → (x,z,-y)", () => {

  nearVec(blenderToThreeVector([1, 2, 3]), [1, 3, -2]);

  // Blender +Z (lên) → Three +Y (lên)
  nearVec(blenderToThreeVector([0, 0, 1]), [0, 1, 0]);

  // Blender +Y (vào trong) → Three -Z (vào trong)
  nearVec(blenderToThreeVector([0, 1, 0]), [0, 0, -1]);
});

test("rotation: R' = C·R giữ nguyên trục cục bộ của đèn", () => {

  const rand = rng(7);

  for (let i = 0; i < 200; i++) {

    const qb = randomQuaternion(rand);

    const qt = blenderToThreeQuaternion(qb);

    // Hướng phát (−Z cục bộ), chiều rộng (X), chiều cao (Y)
    for (const axis of [[0, 0, -1], [1, 0, 0], [0, 1, 0]]) {

      const expected = blenderToThreeVector(
        rotateVector(qb, axis)
      );

      nearVec(rotateVector(qt, axis), expected, 1e-9);
    }
  }
});

test("emissionDirection khớp với vector đã đổi hệ trục", () => {

  // Đèn Blender mặc định (không xoay) chiếu xuống −Z (Blender)
  // = xuống −Y (Three).
  const qt = blenderToThreeQuaternion([0, 0, 0, 1]);

  nearVec(emissionDirection(qt), [0, -1, 0]);
});

test("Z_UP và Y_UP cho cùng kết quả", () => {

  const rand = rng(11);

  const qb = randomQuaternion(rand);

  const pb = [1.5, -2.25, 3.75];

  const blender = {
    name: "L", type: "AREA", color: [1, 1, 1], energy: 100,
    size: 2, size_y: 1, shape: "RECTANGLE",
    position: pb, quaternion: qb
  };

  const yup = {
    ...blender,
    position: blenderToThreeVector(pb),
    quaternion: blenderToThreeQuaternion(qb)
  };

  const a = convertLight(blender, { coordinateSystem: "Z_UP" });
  const b = convertLight(yup, { coordinateSystem: "Y_UP" });

  nearVec(a.position, b.position);
  nearVec(a.quaternion, b.quaternion);
  nearVec(a.direction, b.direction);
});

test("quaternionFromEmission đưa −Z về đúng hướng", () => {

  const rand = rng(3);

  for (let i = 0; i < 100; i++) {

    const d = [rand() - .5, rand() - .5, rand() - .5];

    const l = Math.hypot(...d);

    const unit = d.map(v => v / l);

    const q = quaternionFromEmission(unit);

    nearVec(emissionDirection(q), unit, 1e-9);
  }

  nearVec(
    emissionDirection(quaternionFromEmission([0, 0, 1])),
    [0, 0, 1]
  );
});


/* =========================================
   LT08 — PHOTOMETRIC CONVERSION
========================================= */

test("POINT: P/(4π) và KHÔNG có hệ số 683", () => {

  const { intensity, unit } = convertEnergy({
    type: "POINT", energy: 1800
  });

  near(intensity, 1800 / (4 * Math.PI), 1e-9);

  assert.equal(unit, "cd");

  // Giá trị cd trong GLB mode Standard (683 lm/W) lớn gấp 683 lần:
  near(97832.54351858806 / 683, intensity, 1e-6);
});

test("SPOT: cùng cường độ với POINT cùng công suất", () => {

  near(
    convertEnergy({ type: "SPOT", energy: 500 }).intensity,
    convertEnergy({ type: "POINT", energy: 500 }).intensity
  );
});

test("SUN: E = strength", () => {

  const r = convertEnergy({ type: "SUN", energy: 3.5 });

  near(r.intensity, 3.5);
  assert.equal(r.unit, "W/m²");
});

test("AREA: L = P / (π·A), RECTANGLE", () => {

  const r = convertEnergy({
    type: "AREA", energy: 100, size: 2, size_y: 1,
    shape: "RECTANGLE"
  });

  near(r.intensity, 100 / (Math.PI * 2), 1e-9);
  assert.equal(r.unit, "nit");
});

test("AREA: DISK dùng hình chữ nhật cùng diện tích", () => {

  const g = areaGeometry({ size: 2, shape: "DISK" });

  near(g.area, Math.PI, 1e-12);

  near(g.width * g.height, Math.PI, 1e-12);

  assert.ok(g.notes.length === 1);
});

test("exposure ánh sáng nhân 2^stops", () => {

  near(
    convertEnergy({ type: "SUN", energy: 1, exposure: 2 }).intensity,
    4
  );
});

test("normalize=false theo đúng công thức Cycles", () => {

  near(
    convertEnergy({
      type: "POINT", energy: 10, normalize: false, radius: 0.5
    }).intensity,
    10 * 0.25
  );

  near(
    convertEnergy({
      type: "AREA", energy: 10, size: 4, size_y: 4,
      shape: "SQUARE", normalize: false
    }).intensity,
    10 / Math.PI
  );
});

test("SPOT cone: smoothstep của Cycles ≡ smoothstep của Three.js", () => {

  const smooth = x => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
  };

  for (const size of [0.4, 0.8, 1.6, Math.PI]) {

    for (const blend of [0, 0.15, 0.3, 0.75, 1]) {

      const half = size / 2;

      const { angle, penumbra } = convertSpotCone({
        spot_size: size, spot_blend: blend
      });

      near(angle, half, 1e-12);

      const cosHalf = Math.cos(half);

      const coneCos = Math.cos(angle);

      const penumbraCos = Math.cos(angle * (1 - penumbra));

      for (let k = 0; k <= 40; k++) {

        const theta = half * 1.1 * k / 40;

        const c = Math.cos(theta);

        // Cycles: smoothstep((c − cosHalf) / ((1 − cosHalf)·blend))
        const cycles = blend === 0
          ? (c >= cosHalf ? 1 : 0)
          : smooth((c - cosHalf) / ((1 - cosHalf) * blend));

        // Three: smoothstep(coneCos, penumbraCos, c)
        const three = penumbraCos === coneCos
          ? (c >= coneCos ? 1 : 0)
          : smooth((c - coneCos) / (penumbraCos - coneCos));

        near(cycles, three, 1e-9,
          `size ${size} blend ${blend} θ ${theta}: ${cycles} vs ${three}`);
      }
    }
  }
});

test("convertSpotCone kẹp spot_size > 180°", () => {

  const r = convertSpotCone({ spot_size: 4, spot_blend: 0.2 });

  near(r.angle, Math.PI / 2);
  assert.ok(r.notes.length);
});


/* =========================================
   LT10 — COLOR MANAGEMENT
========================================= */

test("Exposure_three = 2^Exposure_blender", () => {

  near(exposureToThree(0), 1);
  near(exposureToThree(1), 2);
  near(exposureToThree(-2), 0.25);
  near(exposureToThree("abc"), 1);
});

test("AgX: không tuyên bố giống hệt; Look khác None bị ghi chú", () => {

  const a = resolveColorManagement({
    view_transform: "AgX", look: "None", exposure: 0
  });

  assert.equal(a.mapping, "AgXToneMapping");
  assert.equal(a.exposure, 1);
  assert.equal(a.exact, false);
  assert.ok(a.notes.some(n => n.includes("AgX")));

  const b = resolveColorManagement({
    view_transform: "AgX", look: "AgX - Punchy", exposure: 1
  });

  assert.ok(b.notes.some(n => n.includes("Punchy")));
  assert.equal(b.exposure, 2);

  const c = resolveColorManagement({ view_transform: "False Color" });

  assert.equal(c.mapping, "AgXToneMapping");
  assert.ok(c.notes.some(n => n.includes("False Color")));
});

test("ColorManagement ghi renderer một lần, không nhân đôi exposure", () => {

  const renderer = {};

  const cm = new ColorManagement(renderer);

  cm.applyFallback(1);

  assert.equal(renderer.toneMapping, THREE.AgXToneMapping);

  cm.apply({ view_transform: "AgX", look: "None", exposure: 1 });

  assert.equal(renderer.toneMappingExposure, 2);

  cm.apply({ view_transform: "Standard", exposure: 0 });

  assert.equal(renderer.toneMapping, THREE.NoToneMapping);
  assert.equal(renderer.toneMappingExposure, 1);
});


/* =========================================
   VALIDATION
========================================= */

const good = {
  POINT: {
    name: "P", type: "POINT", position: [0, 1, 2],
    color: [1, 1, 1], energy: 100
  },
  SPOT: {
    name: "S", type: "SPOT", position: [0, 1, 2],
    quaternion: [0, 0, 0, 1], color: [1, 1, 1], energy: 100,
    spot_size: 0.8, spot_blend: 0.3
  },
  SUN: {
    name: "U", type: "SUN", direction: [0, -1, 0],
    color: [1, 1, 1], energy: 3
  },
  AREA: {
    name: "A", type: "AREA", position: [0, 1, 2],
    quaternion: [0, 0, 0, 1], color: [1, 1, 1], energy: 100,
    size: 2, size_y: 1, shape: "RECTANGLE"
  }
};

test("validateEntry: bốn loại đèn hợp lệ", () => {

  for (const type of Object.keys(good)) {

    assert.equal(validateEntry(good[type]), null, type);
  }
});

test("validateEntry: thiếu trường bắt buộc", () => {

  const cases = [
    ["POINT", { position: undefined }],
    ["POINT", { color: [1, 1] }],
    ["POINT", { energy: -1 }],
    ["POINT", { energy: NaN }],
    ["SPOT", { spot_size: undefined }],
    ["SPOT", { spot_blend: 2 }],
    ["SPOT", { spot_size: 9 }],
    ["SUN", { direction: undefined }],
    ["AREA", { quaternion: undefined }],
    ["AREA", { size: 0 }],
    ["AREA", { shape: undefined }],
    ["AREA", { size_y: undefined }]
  ];

  for (const [type, patch] of cases) {

    const entry = { ...good[type], ...patch };

    assert.ok(
      validateEntry(entry),
      `${type} ${JSON.stringify(patch)} should be invalid`
    );
  }

  assert.ok(validateEntry({ ...good.POINT, type: "HEMI" }));
  assert.ok(validateEntry(null));
});

test("AREA shape DISK/SQUARE không cần size_y", () => {

  assert.equal(
    validateEntry({ ...good.AREA, shape: "DISK", size_y: undefined }),
    null
  );

  assert.equal(
    validateEntry({ ...good.AREA, shape: "SQUARE", size_y: undefined }),
    null
  );
});

test("validateLightingJSON: các lỗi bắt buộc fallback", () => {

  assert.throws(() => validateLightingJSON(null), /root/);
  assert.throws(() => validateLightingJSON({}), /lights/);
  assert.throws(() => validateLightingJSON({ lights: [] }), /empty/);

  assert.throws(
    () => validateLightingJSON({ version: 2, lights: [good.POINT] }),
    /version/
  );

  assert.throws(
    () => validateLightingJSON({ lights: [{ type: "POINT" }] }),
    /No valid light entries/
  );

  assert.throws(
    () => validateLightingJSON({
      lights: [{ ...good.POINT, energy: 0 }]
    }),
    /No valid light entries/
  );
});

test("validateLightingJSON: bỏ entry hỏng, giữ entry tốt", () => {

  const r = validateLightingJSON({
    version: 1,
    lights: [good.POINT, { type: "SPOT" }, good.SUN],
    colorManagement: { view_transform: "AgX", exposure: 0 }
  });

  assert.equal(r.lights.length, 2);
  assert.equal(r.skipped.length, 1);
  assert.equal(r.colorManagement.view_transform, "AgX");
});


/* =========================================
   FETCH
========================================= */

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => body
});

test("fetch: 404 → lý do HTTP cụ thể", async () => {

  await assert.rejects(
    fetchLightingJSON(["a.json"], {
      fetchImpl: async () => response(404, "")
    }),
    /HTTP 404 a\.json/
  );
});

test("fetch: JSON sai cú pháp", async () => {

  await assert.rejects(
    fetchLightingJSON(["a.json"], {
      fetchImpl: async () => response(200, "{ not json")
    }),
    /JSON syntax error/
  );
});

test("fetch: URL đầu lỗi → thử URL kế tiếp", async () => {

  const calls = [];

  const result = await fetchLightingJSON(["a", "b"], {
    fetchImpl: async url => {
      calls.push(url);
      return url === "a"
        ? response(404, "")
        : response(200, '{"version":1,"lights":[]}');
    }
  });

  assert.deepEqual(calls, ["a", "b"]);
  assert.equal(result.url, "b");
});

test("fetch: timeout", async () => {

  await assert.rejects(
    fetchLightingJSON(["slow"], {
      timeoutMs: 20,
      fetchImpl: (url, { signal }) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          })
        )
    }),
    /timeout/
  );
});


/* =========================================
   LT04–LT07 — LIGHT FACTORY
========================================= */

const convert = entry => convertLight(entry);

test("mapping loại đèn Blender → Three.js", () => {

  const area = { supported: true, backend: "test" };

  assert.ok(createLight(convert(good.POINT), area).light.isPointLight);
  assert.ok(createLight(convert(good.SPOT), area).light.isSpotLight);
  assert.ok(createLight(convert(good.SUN), area).light.isDirectionalLight);
  assert.ok(createLight(convert(good.AREA), area).light.isRectAreaLight);
});

test("Point/Spot: decay = 2, distance = 0", () => {

  const p = createLight(convert(good.POINT)).light;
  const s = createLight(convert(good.SPOT)).light;

  assert.equal(p.decay, 2);
  assert.equal(p.distance, 0);
  assert.equal(s.decay, 2);
  assert.equal(s.distance, 0);
});

test("màu được gán là Linear sRGB (không convert)", () => {

  const { light } = createLight(
    convert({ ...good.POINT, color: [0.2, 0.5, 0.8] })
  );

  nearVec(light.color.toArray(), [0.2, 0.5, 0.8], 1e-6);
});

test("AREA không hỗ trợ → SpotLight xấp xỉ, có ghi chú, không đổ bóng", () => {

  const entry = createLight(
    convert(good.AREA),
    { supported: false, reason: "no LTC" }
  );

  assert.ok(entry.light.isSpotLight);
  assert.equal(entry.canCastShadow, false);
  assert.ok(entry.notes.some(n => n.includes("no LTC")));
  assert.match(entry.mapping, /xấp xỉ/);

  // I_peak = L · A
  const record = convert(good.AREA);
  near(entry.base, record.intensity * record.area, 1e-9);
});

test("AREA RectAreaLight: hướng + kích thước", () => {

  const record = convert({
    ...good.AREA,
    quaternion: blenderToThreeQuaternion([0, 0, 0, 1])
  });

  const entry = createLight(record, { supported: true, backend: "t" });

  nearVec(
    emissionDirection(entry.light.quaternion.toArray()),
    [0, -1, 0],
    1e-9
  );

  assert.equal(entry.size.width, 2);
  assert.equal(entry.size.height, 1);
});

test("SPOT/SUN: target nằm cùng Group, đúng hướng", () => {

  const entry = createLight(convert({
    ...good.SPOT,
    position: [1, 2, 3],
    quaternion: [0, 0, 0, 1]
  }));

  const dir = emissionDirection([0, 0, 0, 1]);

  nearVec(
    entry.light.target.position.toArray(),
    [1 + dir[0], 2 + dir[1], 3 + dir[2]]
  );

  const group = createLightingGroup([entry]);

  assert.ok(group.children.includes(entry.light.target));
});


/* =========================================
   LT13 — TRANSFORM & SCALE
========================================= */

test("LightingRig: bù s² cho Point/Spot, không bù Sun/Area", () => {

  const entries = [
    createLight(convert(good.POINT)),
    createLight(convert(good.SUN)),
    createLight(convert(good.AREA), { supported: true, backend: "t" })
  ];

  const group = createLightingGroup(entries);

  const fit = {
    center: new THREE.Vector3(1, 2, 3),
    scale: 3
  };

  const rig = new LightingRig({ group, entries, fit, logoY: 0.13 });

  rig.update({ portraitScale: 0.5, lightingScale: 2 });

  const s = 3 * 0.5;

  near(entries[0].light.intensity, entries[0].base * 2 * s * s, 1e-9);
  near(entries[1].light.intensity, entries[1].base * 2, 1e-9);
  near(entries[2].light.intensity, entries[2].base * 2, 1e-9);

  near(entries[2].light.width, 2 * s);
  near(entries[2].light.height, 1 * s);

  // Vị trí đèn trong scene = s · (p − center) + (0, logoY, 0)
  entries[0].light.updateWorldMatrix(true, false);

  const world = entries[0].light.getWorldPosition(new THREE.Vector3());

  nearVec(
    world.toArray(),
    [
      s * (0 - 1),
      s * (1 - 2) + 0.13,
      s * (2 - 3)
    ],
    1e-9
  );

  rig.update({
    portraitScale: 1, lightingScale: 1, compensateModelScale: false
  });

  near(entries[0].light.intensity, entries[0].base, 1e-9);
});

test("bù s² giữ nguyên độ rọi E = I/d² như trong Blender", () => {

  const entry = createLight(convert({
    ...good.POINT,
    position: [0, 0, 2]
  }));

  const group = createLightingGroup([entry]);

  const fit = { center: new THREE.Vector3(), scale: 1.54 };

  new LightingRig({ group, entries: [entry], fit, logoY: 0 })
    .update({});

  // Blender: điểm cách đèn 2 m
  const blenderE = entry.base / (2 * 2);

  // Scene: khoảng cách = s · 2
  const sceneD = 1.54 * 2;

  near(entry.light.intensity / (sceneD * sceneD), blenderE, 1e-9);
});

test("Lighting Group độc lập: không có parent mặc định", () => {

  const group = createLightingGroup([createLight(convert(good.POINT))]);

  assert.equal(group.parent, null);
});


/* =========================================
   LT15 — SHADOW MANAGER
========================================= */

const SHADOW = {
  enabled: true, mapSize: 2048, mobileMapSize: 1024,
  radius: 1.25, bias: -0.0005, normalBias: 0.02,
  padding: 0.12, floatMargin: 0.055, lightDistance: 10
};

const LOGO = { y: 0.13 };

test("chỉ MỘT đèn castShadow, bỏ qua AREA", () => {

  const entries = [
    createLight(convert({ ...good.POINT, name: "far", position: [0, 10, 0], energy: 100 })),
    createLight(convert({ ...good.POINT, name: "near", position: [0, 2, 0], energy: 100 })),
    createLight(convert({ ...good.SUN, energy: 0.5 })),
    createLight(convert({ ...good.AREA, energy: 50000 }), { supported: true, backend: "t" })
  ];

  const group = createLightingGroup(entries);

  new LightingRig({
    group, entries,
    fit: { center: new THREE.Vector3(), scale: 1 }, logoY: LOGO.y
  }).update({});

  // Cố tình bật hết trước khi chọn
  entries.forEach(e => (e.light.castShadow = true));

  const manager = new ShadowManager({ SHADOW, LOGO });

  const { entry, ranking } = manager.select(
    entries, new THREE.Vector3(0, LOGO.y, 0)
  );

  assert.ok(entry);

  const casters = entries.filter(e => e.light.castShadow);

  assert.equal(casters.length, 1);

  assert.notEqual(casters[0].type, "AREA");

  assert.ok(ranking.length >= 2);
  assert.ok(ranking[0].illuminance >= ranking[1].illuminance);
});

test("không có đèn phù hợp → không bật bóng cho AREA", () => {

  const entries = [
    createLight(convert(good.AREA), { supported: true, backend: "t" })
  ];

  const group = createLightingGroup(entries);

  new LightingRig({
    group, entries,
    fit: { center: new THREE.Vector3(), scale: 1 }, logoY: LOGO.y
  }).update({});

  const manager = new ShadowManager({ SHADOW, LOGO });

  const { entry } = manager.select(entries, new THREE.Vector3(0, LOGO.y, 0));

  assert.equal(entry, null);
  assert.equal(entries[0].light.castShadow, false);
});

test("shadow map nhỏ hơn trên mobile, cube map ≤ 1024", () => {

  const manager = new ShadowManager({ SHADOW, LOGO });

  manager.mobile = { matches: true };

  assert.equal(
    manager.mapSizeFor(new THREE.DirectionalLight()), 1024
  );

  manager.mobile = { matches: false };

  assert.equal(
    manager.mapSizeFor(new THREE.DirectionalLight()), 2048
  );

  assert.equal(
    manager.mapSizeFor(new THREE.PointLight()), 1024
  );
});

test("fitDirectional: Sun trong Group có scale vẫn bao phủ logo", () => {

  const entry = createLight(convert({
    ...good.SUN, direction: [0, -1, 0]
  }));

  const group = createLightingGroup([entry]);

  const rig = new LightingRig({
    group, entries: [entry],
    fit: { center: new THREE.Vector3(1, 1, 1), scale: 2.5 },
    logoY: LOGO.y
  });

  rig.update({ portraitScale: 0.7 });

  const manager = new ShadowManager({ SHADOW, LOGO });

  manager.configure(entry.light);

  manager.fitDirectional(entry.light, 1.5, 0.7);

  entry.light.updateWorldMatrix(true, false);
  entry.light.target.updateWorldMatrix(true, false);

  const lightWorld = entry.light.getWorldPosition(new THREE.Vector3());
  const targetWorld = entry.light.target.getWorldPosition(new THREE.Vector3());

  // target đúng tâm logo, đèn ở phía trên (hướng từ trên xuống)
  nearVec(targetWorld.toArray(), [0, LOGO.y, 0], 1e-9);

  assert.ok(lightWorld.y > LOGO.y);

  near(lightWorld.x, 0, 1e-9);
  near(lightWorld.z, 0, 1e-9);

  assert.ok(entry.light.shadow.camera.far > entry.light.shadow.camera.near);
});


/* =========================================
   LT11 — FALLBACK + LOADER LIFECYCLE
========================================= */

function makeHarness({ fetchImpl, LOOKpatch = {} } = {}) {

  const scene = new THREE.Scene();

  const renderer = { isWebGPURenderer: true };

  const LOOK = {
    useImportedLighting: true,
    lightingScale: 1,
    compensateModelScale: true,
    exposure: 1,
    keyIntensity: 2.1,
    fillIntensity: 0.12,
    rimIntensity: 0.65,
    ...LOOKpatch
  };

  const shadowManager = new ShadowManager({ SHADOW, LOGO });

  const fallback = new LightingFallback({
    scene, LOOK, LOGO, shadowManager
  });

  fallback.activate();

  const colorManagement = new ColorManagement(renderer);

  colorManagement.applyFallback(1);

  const events = [];

  const originalDeactivate = fallback.deactivate.bind(fallback);

  fallback.deactivate = () => {
    events.push("fallback.deactivate");
    originalDeactivate();
  };

  let resolveFit;

  const fitPromise = new Promise(r => (resolveFit = r));

  const globalFetch = globalThis.fetch;

  globalThis.fetch = async (...args) => {
    events.push("fetch");
    assert.equal(fallback.active, true, "fallback phải còn sáng khi fetch");
    return fetchImpl(...args);
  };

  const loader = new LightingLoader({
    scene, renderer, colorManagement, shadowManager, fallback,
    LOOK, LOGO,
    urls: ["a.json"],
    getFit: () => fitPromise,
    getPortraitScale: () => 1
  });

  return {
    scene, renderer, LOOK, fallback, colorManagement, loader, events,
    resolveFit: () => resolveFit({
      center: new THREE.Vector3(), scale: 1
    }),
    restore: () => (globalThis.fetch = globalFetch)
  };
}

const sampleJSON = JSON.stringify({
  version: 1,
  lights: [good.POINT, good.SUN],
  colorManagement: { view_transform: "AgX", look: "None", exposure: 1 }
});

test("thành công: rig JS chỉ tắt SAU khi rig JSON sẵn sàng", async () => {

  const h = makeHarness({
    fetchImpl: async () => response(200, sampleJSON)
  });

  try {

    const promise = h.loader.load();

    h.resolveFit();

    const result = await promise;

    assert.equal(result.source, "json");

    assert.deepEqual(h.events, ["fetch", "fallback.deactivate"]);

    assert.equal(h.fallback.active, false);

    // Đúng MỘT Lighting Group
    const groups = h.scene.children.filter(
      c => c.name === "Imported_Lighting_Group"
    );

    assert.equal(groups.length, 1);

    // Exposure đã được áp dụng đúng một lần: 2^1
    assert.equal(h.renderer.toneMappingExposure, 2);

    // Chỉ một caster
    const casters = result.entries.filter(e => e.light.castShadow);

    assert.equal(casters.length, 1);

  } finally { h.restore(); }
});

test("khởi tạo lại không tạo thêm Lighting Group", async () => {

  const h = makeHarness({
    fetchImpl: async () => response(200, sampleJSON)
  });

  try {

    h.resolveFit();

    await h.loader.load();
    await h.loader.load();
    await h.loader.load();

    const groups = h.scene.children.filter(
      c => c.name === "Imported_Lighting_Group"
    );

    assert.equal(groups.length, 1);

  } finally { h.restore(); }
});

test("lỗi 404 → rig JS vẫn sáng, exposure fallback", async () => {

  const h = makeHarness({
    fetchImpl: async () => response(404, "")
  });

  const warn = console.warn;

  const logs = [];

  console.warn = (...a) => logs.push(a.join(" "));

  try {

    h.resolveFit();

    const result = await h.loader.load();

    assert.equal(result.source, "fallback");
    assert.match(result.reason, /HTTP 404/);

    assert.equal(h.fallback.active, true);

    assert.ok(h.scene.children.includes(h.fallback.key));

    assert.ok(
      logs.some(l => l.includes("fallback JS") && l.includes("Reason:"))
    );

    assert.equal(h.renderer.toneMapping, THREE.AgXToneMapping);

  } finally { console.warn = warn; h.restore(); }
});

test("JSON sai cú pháp / lights rỗng / không entry hợp lệ → fallback", async () => {

  const bodies = [
    "{ nope",
    '{"version":1,"lights":[]}',
    '{"version":1,"lights":[{"type":"POINT"}]}',
    '{"version":1}'
  ];

  for (const body of bodies) {

    const h = makeHarness({
      fetchImpl: async () => response(200, body)
    });

    const warn = console.warn;
    console.warn = () => {};

    try {

      h.resolveFit();

      const result = await h.loader.load();

      assert.equal(result.source, "fallback", body);

      assert.equal(h.fallback.active, true, body);

      assert.equal(
        h.scene.children.filter(
          c => c.name === "Imported_Lighting_Group"
        ).length,
        0
      );

    } finally { console.warn = warn; h.restore(); }
  }
});

test("LOOK.useImportedLighting = false → fallback có lý do", async () => {

  const h = makeHarness({
    fetchImpl: async () => response(200, sampleJSON),
    LOOKpatch: { useImportedLighting: false }
  });

  const warn = console.warn;
  console.warn = () => {};

  try {

    const result = await h.loader.load();

    assert.equal(result.source, "fallback");
    assert.match(result.reason, /disabled/);

  } finally { console.warn = warn; h.restore(); }
});

test("rig fallback: LOOK.lightingScale là hệ số tổng duy nhất", () => {

  const scene = new THREE.Scene();

  const LOOK = {
    lightingScale: 2, keyIntensity: 2.1,
    fillIntensity: 0.12, rimIntensity: 0.65
  };

  const f = new LightingFallback({
    scene, LOOK, LOGO,
    shadowManager: new ShadowManager({ SHADOW, LOGO })
  });

  f.activate();

  near(f.key.intensity, 4.2);
  near(f.fill.intensity, 0.24);
  near(f.rim.intensity, 1.3);

  assert.equal(f.key.castShadow, true);
  assert.equal(f.fill.castShadow, false);
  assert.equal(f.rim.castShadow, false);
});


/* =========================================
   illuminanceAt
========================================= */

test("illuminanceAt: I/d² và nón Spot", () => {

  const point = [0, 0, 0];

  near(
    illuminanceAt(
      { type: "POINT", position: [0, 2, 0] }, 100, point
    ),
    25
  );

  const spot = {
    type: "SPOT", position: [0, 2, 0],
    direction: [0, -1, 0], angle: 0.5
  };

  near(illuminanceAt(spot, 100, point), 25, 1e-9);

  spot.direction = [0, 1, 0];

  assert.equal(illuminanceAt(spot, 100, point), 0);

  near(
    illuminanceAt({ type: "SUN" }, 3, point),
    3
  );
});
