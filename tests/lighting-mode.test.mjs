import test from "node:test";
import assert from "node:assert/strict";

import {
  LIGHTING_MODE,
  resolveLightingMode,
  buildLightingReport,
  printLightingReport
} from "../js/lighting/LightingMode.js";

import { loadHDRI, HDRIError } from "../js/lighting/HDRILoader.js";

const OK_HDRI = { ok: true, url: "asset/hdri/hero_hdri.exr" };
const OK_JSON = { ok: true, url: "asset/lighting/hero_lighting.json", lights: 3 };
const BAD_HDRI = { ok: false, reason: "HTTP 404" };
const BAD_JSON = { ok: false, reason: "JSON syntax error" };

test("resolveLightingMode: đủ 4 tổ hợp", () => {
  assert.equal(resolveLightingMode({ hdri: OK_HDRI, json: OK_JSON }), LIGHTING_MODE.COMBINED);
  assert.equal(resolveLightingMode({ hdri: OK_HDRI, json: BAD_JSON }), LIGHTING_MODE.HDRI_ONLY);
  assert.equal(resolveLightingMode({ hdri: BAD_HDRI, json: OK_JSON }), LIGHTING_MODE.JSON_ONLY);
  assert.equal(resolveLightingMode({ hdri: BAD_HDRI, json: BAD_JSON }), LIGHTING_MODE.FALLBACK);
});

test("resolveLightingMode: nguồn chưa tải / null = lỗi", () => {
  assert.equal(resolveLightingMode({ hdri: null, json: undefined }), LIGHTING_MODE.FALLBACK);
  assert.equal(resolveLightingMode({ hdri: OK_HDRI, json: null }), LIGHTING_MODE.HDRI_ONLY);
});

test("báo cáo: có dòng cho từng file + chế độ đang chạy", () => {
  const report = buildLightingReport({
    hdri: OK_HDRI, json: BAD_JSON,
    mode: resolveLightingMode({ hdri: OK_HDRI, json: BAD_JSON })
  });
  const text = report.map(r => r.text).join("\n");
  assert.match(text, /hero_hdri\.exr: ✅ loaded/);
  assert.match(text, /hero_lighting\.json: ❌ failed — JSON syntax error/);
  assert.match(text, /Active mode: HDRI ONLY/);
  assert.equal(report[0].level, "log");
  assert.equal(report[1].level, "warn");
});

test("báo cáo: COMBINED, JSON_ONLY, FALLBACK (+ HDR cũ)", () => {
  const combined = buildLightingReport({ hdri: OK_HDRI, json: OK_JSON, mode: LIGHTING_MODE.COMBINED });
  assert.match(combined.at(-1).text, /COMBINED/);
  assert.match(combined[1].text, /3 lights/);

  const jsonOnly = buildLightingReport({ hdri: BAD_HDRI, json: OK_JSON, mode: LIGHTING_MODE.JSON_ONLY });
  assert.match(jsonOnly.at(-1).text, /JSON ONLY/);
  assert.match(jsonOnly[0].text, /hero_hdri\.exr: ❌ failed — HTTP 404/);

  const fb = buildLightingReport({
    hdri: BAD_HDRI, json: BAD_JSON, mode: LIGHTING_MODE.FALLBACK,
    legacy: { ok: true, name: "studio_wizja_02_2k.hdr", url: "x.hdr" }
  });
  assert.match(fb.map(r => r.text).join("\n"), /studio_wizja_02_2k\.hdr: ✅ loaded as legacy/);
  assert.match(fb.at(-1).text, /FALLBACK/);
  assert.equal(fb.at(-1).level, "warn");
});

test("printLightingReport: ghi đúng mức log/warn", () => {
  const calls = [];
  const sink = {
    log: (...a) => calls.push(["log", ...a]),
    warn: (...a) => calls.push(["warn", ...a])
  };
  printLightingReport(
    buildLightingReport({ hdri: BAD_HDRI, json: OK_JSON, mode: LIGHTING_MODE.JSON_ONLY }),
    sink
  );
  assert.deepEqual(calls.map(c => c[0]), ["warn", "log", "log"]);
});

/* ---------- HDRILoader ---------- */

const fakeLoader = behaviour => () => ({
  loadAsync: async url => behaviour(url)
});

test("loadHDRI: URL đầu lỗi → thử URL kế, trả về URL tải được", async () => {
  const tried = [];
  const result = await loadHDRI(["a.exr", "b.exr"], {
    createLoader: fakeLoader(url => {
      tried.push(url);
      if (url === "a.exr") throw new Error("HTTP 404");
      return { id: "tex" };
    })
  });
  assert.deepEqual(tried, ["a.exr", "b.exr"]);
  assert.equal(result.url, "b.exr");
  assert.deepEqual(result.texture, { id: "tex" });
});

test("loadHDRI: tất cả lỗi → HDRIError nêu lý do từng URL", async () => {
  await assert.rejects(
    loadHDRI(["a.exr", "b.exr"], {
      createLoader: fakeLoader(url => { throw new Error(`boom ${url}`); })
    }),
    err => err instanceof HDRIError &&
      /boom a\.exr \(a\.exr\)/.test(err.message) &&
      /boom b\.exr \(b\.exr\)/.test(err.message)
  );
});

test("loadHDRI: timeout được coi là lỗi", async () => {
  await assert.rejects(
    loadHDRI("slow.exr", {
      timeoutMs: 20,
      createLoader: () => ({ loadAsync: () => new Promise(() => {}) })
    }),
    /timeout 20ms/
  );
});

test("loadHDRI: thiếu loader hoặc URL", async () => {
  await assert.rejects(loadHDRI("a.exr"), /createLoader/);
  await assert.rejects(loadHDRI([], { createLoader: fakeLoader(() => 1) }), /no HDRI URL/);
});
