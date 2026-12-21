import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three/webgpu";

import {
  materialIsEmissive,
  sceneHasEmissive,
  EmissiveBloom
} from "../js/hero/bloom.js";

globalThis.matchMedia ??= () => ({ matches: false });

const mat = (patch = {}) =>
  Object.assign(new THREE.MeshStandardNodeMaterial(), patch);

test("phát hiện vật liệu emissive", () => {

  assert.equal(materialIsEmissive(mat()), false);

  assert.equal(
    materialIsEmissive(mat({ emissive: new THREE.Color(1, 0.4, 0) })),
    true
  );

  /* emissive = 0 hoặc intensity = 0 → không bloom */
  assert.equal(
    materialIsEmissive(mat({
      emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0
    })),
    false
  );

  assert.equal(
    materialIsEmissive(mat({ emissiveMap: new THREE.Texture() })),
    true
  );

  assert.equal(materialIsEmissive(mat({ visible: false, emissive: new THREE.Color(1, 1, 1) })), false);

  /* mảng vật liệu: chỉ cần một cái emissive */
  assert.equal(
    materialIsEmissive([mat(), mat({ emissive: new THREE.Color(0, 1, 0) })]),
    true
  );
});

test("sceneHasEmissive duyệt cả cây, bỏ qua mesh ẩn", () => {

  const scene = new THREE.Scene();

  const group = new THREE.Group();

  const plain = new THREE.Mesh(new THREE.BoxGeometry(), mat());

  const glow = new THREE.Mesh(
    new THREE.BoxGeometry(),
    mat({ emissive: new THREE.Color(1, 0.2, 0.1), emissiveIntensity: 3 })
  );

  group.add(plain, glow);

  scene.add(group);

  assert.equal(sceneHasEmissive(scene), true);

  glow.visible = false;

  assert.equal(sceneHasEmissive(scene), false);
});

function fakeRenderer() {

  const calls = [];

  return {
    calls,
    render: (...args) => calls.push(["render", args.length]),
    toneMapping: THREE.AgXToneMapping,
    outputColorSpace: THREE.SRGBColorSpace
  };
}

const CONFIG = { mode: "auto", strength: 0.85, radius: 0.5, threshold: 0, mobileStrength: 0.8 };

test("auto + không có emissive → render trực tiếp, không dựng pipeline", () => {

  const renderer = fakeRenderer();

  const scene = new THREE.Scene();

  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), mat()));

  const bloom = new EmissiveBloom({
    renderer, scene, camera: new THREE.PerspectiveCamera(), config: CONFIG
  });

  assert.equal(bloom.refresh(), false);

  bloom.render();

  assert.deepEqual(renderer.calls, [["render", 2]]);

  assert.equal(bloom.processing, null);
});

test("mode off → luôn render trực tiếp dù có emissive", () => {

  const renderer = fakeRenderer();

  const scene = new THREE.Scene();

  scene.add(new THREE.Mesh(
    new THREE.BoxGeometry(),
    mat({ emissive: new THREE.Color(1, 1, 1) })
  ));

  const bloom = new EmissiveBloom({
    renderer, scene, camera: new THREE.PerspectiveCamera(),
    config: { ...CONFIG, mode: "off" }
  });

  assert.equal(bloom.refresh(), false);

  bloom.render();

  assert.equal(renderer.calls.length, 1);
});

test("lỗi dựng/render pipeline → tự tắt bloom, vẫn render được", () => {

  const renderer = fakeRenderer();   // thiếu API thật → PostProcessing lỗi

  const scene = new THREE.Scene();

  scene.add(new THREE.Mesh(
    new THREE.BoxGeometry(),
    mat({ emissive: new THREE.Color(1, 0.5, 0) })
  ));

  const warn = console.warn;

  const log = console.log;

  console.warn = () => {};

  console.log = () => {};

  try {

    const bloom = new EmissiveBloom({
      renderer, scene, camera: new THREE.PerspectiveCamera(), config: CONFIG
    });

    bloom.refresh();

    assert.doesNotThrow(() => bloom.render());

    assert.ok(renderer.calls.length >= 1, "phải render trực tiếp sau khi bloom lỗi");

  } finally {

    console.warn = warn;

    console.log = log;
  }
});
