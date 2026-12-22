import test from "node:test";
import assert from "node:assert/strict";

import {
  UniversalMaterial,
  isUniversal,
  usesAlpha
} from "../js/hero/universal-material.js";

/* ---------- THREE giả ---------- */

class FakeTexture {
  constructor(name) { this.isTexture = true; this.name = name; this.disposed = false; }
  dispose() { this.disposed = true; }
}

class FakeMaterial {
  constructor(params = {}) {
    this.isMaterial = true;
    this.userData = {};
    this.disposed = false;
    Object.assign(this, params);
  }
  dispose() { this.disposed = true; }
}

const makeTHREE = (failing = new Set()) => ({
  SRGBColorSpace: "srgb",
  NoColorSpace: "",
  RepeatWrapping: 1000,
  LinearMipmapLinearFilter: 1008,
  LinearFilter: 1006,
  FrontSide: 0,
  DoubleSide: 2,
  TextureLoader: class {
    async loadAsync(url) {
      if ([...failing].some(f => url.includes(f))) throw new Error(`HTTP 404 ${url}`);
      return new FakeTexture(url);
    }
  },
  MeshStandardMaterial: FakeMaterial
});

const URLS = {
  baseColor: ["local/software_logo_master_BC.webp", "raw/software_logo_master_BC.webp"],
  orm: ["local/software_logo_master_ORM.webp"],
  emissive: ["local/software_logo_master_E.webp"]
};

const CONFIG = {
  alphaMode: "cutout", alphaCutoff: 0.5,
  roughness: 1, metalness: 1, aoIntensity: 1, emissiveIntensity: 1,
  anisotropy: 4, side: "auto",
  fallbackRoughness: 0.5, fallbackMetalness: 0
};

const make = async ({ failing, config = {}, maxAnisotropy = 16 } = {}) => {
  const THREE = makeTHREE(failing);
  const universal = new UniversalMaterial({
    THREE, urls: URLS, config: { ...CONFIG, ...config }, maxAnisotropy
  });
  await universal.load();
  return { THREE, universal };
};

/* Model giả: n mesh, mỗi mesh có material GLB riêng + texture riêng. */

const makeModel = (count, { side = 0, uv = true } = {}) => {
  const meshes = Array.from({ length: count }, (_, i) => ({
    isMesh: true,
    name: `mesh${i}`,
    geometry: { attributes: uv ? { uv: {}, position: {} } : { position: {} } },
    material: new FakeMaterial({
      side,
      map: new FakeTexture(`glb-map-${i}`),
      normalMap: new FakeTexture(`glb-normal-${i}`)
    })
  }));
  return {
    meshes,
    traverse(cb) { cb(this); meshes.forEach(cb); }
  };
};

/* ---------- tải texture ---------- */

test("texture: cấu hình đúng color space / flipY / anisotropy", async () => {
  const { universal, THREE } = await make({ maxAnisotropy: 8 });
  assert.equal(universal.ready, true);
  const { baseColor, orm, emissive } = universal.maps;
  assert.equal(baseColor.colorSpace, THREE.SRGBColorSpace);
  assert.equal(emissive.colorSpace, THREE.SRGBColorSpace);
  assert.equal(orm.colorSpace, THREE.NoColorSpace, "ORM là dữ liệu tuyến tính");
  for (const t of [baseColor, orm, emissive]) {
    assert.equal(t.flipY, false, "UV glTF: không lật");
    assert.equal(t.anisotropy, 4);
    assert.equal(t.wrapS, THREE.RepeatWrapping);
  }
});

test("texture: anisotropy bị chặn bởi giới hạn GPU", async () => {
  const { universal } = await make({ maxAnisotropy: 2 });
  assert.equal(universal.maps.orm.anisotropy, 2);
});

test("texture: URL đầu lỗi → dùng URL kế (cục bộ → raw)", async () => {
  const { universal } = await make({ failing: new Set(["local/software_logo_master_BC"]) });
  assert.equal(universal.ready, true);
  assert.match(universal.maps.baseColor.name, /^raw\//);
});

/* ---------- material dùng chung ---------- */

test("ORM là MỘT texture cho AO (R) + Roughness (G) + Metallic (B)", async () => {
  const { universal } = await make();
  const m = universal.resolve(null);
  assert.equal(m.aoMap, universal.maps.orm);
  assert.equal(m.roughnessMap, universal.maps.orm);
  assert.equal(m.metalnessMap, universal.maps.orm);
  assert.equal(m.map, universal.maps.baseColor);
  assert.equal(m.emissiveMap, universal.maps.emissive);
  assert.equal(m.emissive, 0xffffff);
  assert.equal(m.roughness, 1);
  assert.equal(m.metalness, 1);
  assert.equal(isUniversal(m), true);
});

test("apply: 40 mesh / 8 sub-model → đúng MỘT material, texture dùng lại", async () => {
  const { universal } = await make();
  const models = Array.from({ length: 8 }, () => makeModel(5));
  const geometries = models.map(m => m.meshes.map(x => x.geometry));
  const names = models.map(m => m.meshes.map(x => x.name));

  for (const model of models) universal.apply(model);

  const used = new Set(models.flatMap(m => m.meshes.map(x => x.material)));
  assert.equal(used.size, 1);
  assert.equal(universal.materials.size, 1);
  assert.equal(universal.totals.meshes, 40);
  assert.equal(universal.totals.originalMaterials, 40);

  /* geometry / tên (hierarchy) giữ nguyên. */
  models.forEach((m, i) => m.meshes.forEach((x, j) => {
    assert.equal(x.geometry, geometries[i][j]);
    assert.equal(x.name, names[i][j]);
  }));
});

test("apply: giải phóng material + texture gốc, không đụng texture dùng chung", async () => {
  const { universal } = await make();
  const model = makeModel(3);
  const originals = model.meshes.map(x => x.material);
  const originalTextures = originals.flatMap(m => [m.map, m.normalMap]);

  const stats = universal.apply(model);

  assert.equal(stats.disposedMaterials, 3);
  assert.equal(stats.disposedTextures, 6);
  assert.ok(originals.every(m => m.disposed));
  assert.ok(originalTextures.every(t => t.disposed));
  assert.ok(Object.values(universal.maps).every(t => !t.disposed));
  assert.equal(universal.resolve(null).disposed, false);
});

test("apply: texture gốc dùng chung giữa các mesh chỉ bị dispose một lần", async () => {
  const { universal } = await make();
  const model = makeModel(2);
  const shared = new FakeTexture("shared");
  model.meshes.forEach(x => { x.material.map = shared; });
  let disposeCalls = 0;
  shared.dispose = () => { disposeCalls++; };
  universal.apply(model);
  assert.equal(disposeCalls, 1);
});

test("apply: mesh thiếu UV giữ material gốc và texture của nó", async () => {
  const { universal } = await make();
  const model = makeModel(2);
  const noUv = makeModel(1, { uv: false });
  const merged = {
    traverse(cb) { model.meshes.forEach(cb); noUv.meshes.forEach(cb); }
  };
  const keptMaterial = noUv.meshes[0].material;

  const stats = universal.apply(merged);

  assert.equal(stats.noUV, 1);
  assert.equal(stats.meshes, 2);
  assert.equal(noUv.meshes[0].material, keptMaterial);
  assert.equal(keptMaterial.disposed, false);
  assert.equal(keptMaterial.map.disposed, false);
});

test("side auto: theo GLB gốc → tối đa 2 material khi trộn mặt đơn / đôi", async () => {
  const { universal, THREE } = await make();
  const front = makeModel(2, { side: THREE.FrontSide });
  const double = makeModel(2, { side: THREE.DoubleSide });
  universal.apply(front);
  universal.apply(double);
  assert.equal(universal.materials.size, 2);
  assert.equal(front.meshes[0].material.side, THREE.FrontSide);
  assert.equal(double.meshes[0].material.side, THREE.DoubleSide);
  assert.equal(front.meshes[0].material, front.meshes[1].material);
});

test("side cấu hình cứng: front / double luôn một material", async () => {
  for (const [side, expected] of [["front", 0], ["double", 2]]) {
    const { universal, THREE } = await make({ config: { side } });
    const a = makeModel(2, { side: THREE.DoubleSide });
    const b = makeModel(2, { side: THREE.FrontSide });
    universal.apply(a); universal.apply(b);
    assert.equal(universal.materials.size, 1);
    assert.equal(a.meshes[0].material.side, expected);
  }
});

/* ---------- alpha ---------- */

test("alphaMode: cutout / blend / opaque", async () => {
  const cutout = (await make()).universal.resolve(null);
  assert.equal(cutout.alphaTest, 0.5);
  assert.equal(usesAlpha(cutout), true);

  const blend = (await make({ config: { alphaMode: "blend" } })).universal.resolve(null);
  assert.equal(blend.transparent, true);
  assert.equal(blend.depthWrite, false);
  assert.equal(usesAlpha(blend), true);

  const opaque = (await make({ config: { alphaMode: "opaque" } })).universal.resolve(null);
  assert.ok(!opaque.alphaTest);
  assert.ok(!opaque.transparent);
  assert.equal(usesAlpha(opaque), false);
});

/* ---------- thiếu texture ---------- */

test("thiếu Base Color → tắt hẳn, sub-model giữ material gốc", async () => {
  const { universal } = await make({ failing: new Set(["_BC"]) });
  assert.equal(universal.ready, false);
  const model = makeModel(2);
  const before = model.meshes.map(x => x.material);
  const stats = universal.apply(model);
  assert.equal(stats.meshes, 0);
  assert.deepEqual(model.meshes.map(x => x.material), before);
  assert.ok(before.every(m => !m.disposed));
  const text = universal.report().map(l => l.text).join("\n");
  assert.match(text, /baseColor texture: ❌ failed/);
  assert.match(text, /Universal material OFF/);
});

test("thiếu ORM → dùng roughness / metalness mặc định, không có aoMap", async () => {
  const { universal } = await make({ failing: new Set(["_ORM"]) });
  assert.equal(universal.ready, true);
  const m = universal.resolve(null);
  assert.equal(m.aoMap, undefined);
  assert.equal(m.roughnessMap, undefined);
  assert.equal(m.roughness, 0.5);
  assert.equal(m.metalness, 0);
});

test("thiếu Emissive → không phát sáng", async () => {
  const { universal } = await make({ failing: new Set(["_E.webp"]) });
  const m = universal.resolve(null);
  assert.equal(m.emissiveMap, undefined);
  assert.equal(m.emissive, undefined);
});

/* ---------- báo cáo ---------- */

test("báo cáo console: từng texture + tổng kết số material trước / sau", async () => {
  const { universal } = await make();
  universal.apply(makeModel(3));
  universal.apply(makeModel(2));
  const lines = universal.report();
  const text = lines.map(l => l.text).join("\n");
  assert.match(text, /baseColor texture: ✅ loaded/);
  assert.match(text, /orm texture: ✅ loaded/);
  assert.match(text, /emissive texture: ✅ loaded/);
  assert.match(text, /5 meshes in 2 sub-models → 1 shared material \(was 5\)/);
  assert.match(text, /3 shared textures; freed 5 materials \/ 10 textures/);
});

test("dispose: giải phóng material + texture dùng chung", async () => {
  const { universal } = await make();
  const maps = Object.values(universal.maps);
  const material = universal.resolve(null);
  universal.dispose();
  assert.ok(maps.every(t => t.disposed));
  assert.equal(material.disposed, true);
  assert.equal(universal.ready, false);
});

/* ---------- Emissive Intensity ---------- */

test("emissiveIntensity: giá trị khởi tạo từ config áp vào material", async () => {
  const { universal } = await make({ config: { emissiveIntensity: 2.5 } });
  assert.equal(universal.resolve(null).emissiveIntensity, 2.5);
});

test("setEmissiveIntensity: đổi tức thì mọi material dùng chung (cả bản side khác)", async () => {
  const { universal, THREE } = await make();
  const front = universal.resolve(makeModel(1, { side: THREE.FrontSide }).meshes[0].material);
  const double = universal.resolve(makeModel(1, { side: THREE.DoubleSide }).meshes[0].material);
  assert.notEqual(front, double);

  assert.equal(universal.setEmissiveIntensity(3), true);
  assert.equal(front.emissiveIntensity, 3);
  assert.equal(double.emissiveIntensity, 3);
  assert.equal(front.needsUpdate, true, "báo cho vật liệu node WebGPU");

  /* Bản tạo về sau cũng mang cường độ mới. */
  universal.materials.clear();
  assert.equal(universal.resolve(null).emissiveIntensity, 3);
});

test("setEmissiveIntensity: không đổi → false, không đụng material", async () => {
  const { universal } = await make();
  const material = universal.resolve(null);
  material.needsUpdate = false;
  assert.equal(universal.setEmissiveIntensity(1), false);
  assert.equal(material.needsUpdate, false);
});

test("setEmissiveIntensity: 0 = tắt phát sáng, âm → 0, NaN → 1", async () => {
  const { universal } = await make();
  const material = universal.resolve(null);
  universal.setEmissiveIntensity(0);
  assert.equal(material.emissiveIntensity, 0);
  universal.setEmissiveIntensity(-4);
  assert.equal(material.emissiveIntensity, 0);
  universal.setEmissiveIntensity(NaN);
  assert.equal(material.emissiveIntensity, 1);
});

test("setEmissiveIntensity: không có texture Emissive thì material không bị đụng", async () => {
  const { universal } = await make({ failing: new Set(["_E.webp"]) });
  const material = universal.resolve(null);
  material.needsUpdate = false;
  universal.setEmissiveIntensity(4);
  assert.equal(material.emissiveIntensity, undefined);
  assert.equal(material.needsUpdate, false);
});

/* ---------- load-first (độc lập, không phụ thuộc HDRILoader) ---------- */

import { loadFirstAvailable, LoadError } from "../js/hero/load-first.js";

test("loadFirstAvailable: URL đầu lỗi → URL kế; tất cả lỗi → LoadError nêu từng URL", async () => {
  const loader = fail => () => ({
    loadAsync: async url => { if (fail(url)) throw new Error(`HTTP 404`); return { url }; }
  });

  const ok = await loadFirstAvailable(["a", "b"], { createLoader: loader(u => u === "a") });
  assert.equal(ok.url, "b");

  await assert.rejects(
    loadFirstAvailable(["a", "b"], { createLoader: loader(() => true), label: "orm texture" }),
    err => err instanceof LoadError &&
      /Cannot load orm texture/.test(err.message) &&
      /HTTP 404 \(a\)/.test(err.message) && /HTTP 404 \(b\)/.test(err.message)
  );
  await assert.rejects(loadFirstAvailable([], { createLoader: loader(() => false) }), /no asset URL/);
  await assert.rejects(loadFirstAvailable("a"), /createLoader/);
});

test("universal-material.js không import module nào ngoài ./load-first.js", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../js/hero/universal-material.js", import.meta.url), "utf8");
  const imports = [...source.matchAll(/^import .*?from "([^"]+)"/gms)].map(m => m[1]);
  assert.deepEqual(imports, ["./load-first.js"]);
});
