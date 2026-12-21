/* Doi chieu exporter Python (matrix doc lap) voi LightConverter/LightFactory.
   Can chay `python3 tests/test_exporter.py` truoc de sinh file JSON. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import * as THREE from "three/webgpu";

import { validateLightingJSON } from "../js/lighting/LightingLoader.js";
import { createLight } from "../js/lighting/LightFactory.js";

const file = new URL("./.generated/exporter_crosscheck.json", import.meta.url);

const skip = !existsSync(file);

const data = skip ? null : JSON.parse(readFileSync(file, "utf8"));

const near = (a, b, eps, msg) =>
  assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} ≉ ${b}`);

const nearVec = (a, b, eps, msg) =>
  a.forEach((v, i) => near(v, b[i], eps, `${msg}[${i}]`));

test("exporter Y_UP → Three.js: hướng, trục X/Y, vị trí khớp ma trận độc lập",
  { skip }, () => {

  const parsed = validateLightingJSON(data.y_up);

  assert.equal(parsed.lights.length, 6);

  for (const { record } of parsed.lights) {

    const exp = data.expected[record.name];

    const entry = createLight(record, { supported: true, backend: "t" });

    const { light } = entry;

    light.updateMatrixWorld(true);

    const q = light.quaternion;

    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);

    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q);

    const ay = new THREE.Vector3(0, 1, 0).applyQuaternion(q);

    nearVec(dir.toArray(), exp.direction, 1e-7, `${record.name} dir`);
    nearVec(ax.toArray(), exp.axis_x, 1e-7, `${record.name} axisX`);
    nearVec(ay.toArray(), exp.axis_y, 1e-7, `${record.name} axisY`);
    nearVec(light.position.toArray(), exp.position, 1e-7,
      `${record.name} pos`);
  }
});

test("Z_UP (loader tự đổi) ≡ Y_UP (exporter đổi)", { skip }, () => {

  const a = validateLightingJSON(data.y_up).lights;

  const b = validateLightingJSON(data.z_up).lights;

  assert.equal(a.length, b.length);

  for (let i = 0; i < a.length; i++) {

    const x = a[i].record;
    const y = b[i].record;

    assert.equal(x.name, y.name);

    nearVec(x.position, y.position, 1e-7, `${x.name} position`);

    nearVec(x.direction, y.direction, 1e-7, `${x.name} direction`);

    // quaternion q và −q là cùng một phép xoay
    const dot = Math.abs(
      x.quaternion.reduce((s, v, k) => s + v * y.quaternion[k], 0)
    );

    near(dot, 1, 1e-7, `${x.name} quaternion`);

    near(x.intensity, y.intensity, 1e-9, `${x.name} intensity`);
  }
});

test("năng lượng đi qua exporter không bị đổi", { skip }, () => {

  const point = data.y_up.lights.find(l => l.name === "Point");

  assert.equal(point.energy, 1800);

  const record = validateLightingJSON(data.y_up)
    .lights.find(l => l.record.name === "Point").record;

  near(record.intensity, 1800 / (4 * Math.PI), 1e-9, "cd");

  // Temp_Light: exposure +1 stop → ×2, mau nhiet do nhan vao color
  const temp = validateLightingJSON(data.y_up)
    .lights.find(l => l.record.name === "Temp_Light").record;

  // normalize=false, radius 0.1: I = P · 2^exp · r²
  near(temp.intensity, 100 * 2 * 0.1 * 0.1, 1e-9, "temp intensity");

  nearVec(temp.color, [1, 0.6, 0.3], 1e-12, "temp color");
});
