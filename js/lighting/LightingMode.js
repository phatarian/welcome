/* =========================================
   PHATARIAN — lighting/LightingMode.js

   Quyết định chế độ ánh sáng của Hero từ kết quả tải HAI
   nguồn, và dựng báo cáo console.

     hero_hdri.exr  +  hero_lighting.json   →  chế độ
     ─────────────────────────────────────────────────────
     OK             +  OK                   →  COMBINED   HDRI + đèn JSON
     OK             +  lỗi                  →  HDRI_ONLY  chỉ HDRI
     lỗi            +  OK                   →  JSON_ONLY  chỉ đèn JSON
     lỗi            +  lỗi                  →  FALLBACK   rig mặc định
                                                          (như phiên bản cũ)

   Thuần (không đụng Three.js / DOM) → kiểm thử bằng Node.
========================================= */

export const LIGHTING_MODE = Object.freeze({

  COMBINED: "combined",

  HDRI_ONLY: "hdri-only",

  JSON_ONLY: "json-only",

  FALLBACK: "fallback"
});

export const MODE_LABEL = Object.freeze({

  [LIGHTING_MODE.COMBINED]:
    "COMBINED — HDRI environment + hero_lighting.json lights",

  [LIGHTING_MODE.HDRI_ONLY]:
    "HDRI ONLY — hero_hdri.exr environment (no JSON lights)",

  [LIGHTING_MODE.JSON_ONLY]:
    "JSON ONLY — hero_lighting.json lights (no HDRI environment)",

  [LIGHTING_MODE.FALLBACK]:
    "FALLBACK — default JS key/fill/rim rig (previous version)"
});

/*
  hdri / json: { ok: boolean, ... } hoặc null (chưa tải = lỗi).
*/
export function resolveLightingMode({ hdri, json }) {

  const hdriOk = Boolean(hdri?.ok);

  const jsonOk = Boolean(json?.ok);

  if (hdriOk && jsonOk) return LIGHTING_MODE.COMBINED;

  if (hdriOk) return LIGHTING_MODE.HDRI_ONLY;

  if (jsonOk) return LIGHTING_MODE.JSON_ONLY;

  return LIGHTING_MODE.FALLBACK;
}

/*
  Báo cáo trạng thái tải — LUÔN in (không phụ thuộc ?lookdev).

  Trả về mảng { level: "log" | "warn", text } để in ra console
  (và để test kiểm tra nội dung).
*/
export function buildLightingReport({
  hdri,
  json,
  mode,
  hdriName = "hero_hdri.exr",
  jsonName = "hero_lighting.json",
  legacy = null
}) {

  const lines = [];

  if (hdri?.ok) {

    lines.push({
      level: "log",
      text: `[Lighting] ${hdriName}: ✅ loaded (${hdri.url})`
    });

  } else {

    lines.push({
      level: "warn",
      text:
        `[Lighting] ${hdriName}: ❌ failed — ` +
        `${hdri?.reason ?? "not loaded"}`
    });
  }

  if (json?.ok) {

    const count = Number.isFinite(json.lights)
      ? `, ${json.lights} light${json.lights === 1 ? "" : "s"}`
      : "";

    lines.push({
      level: "log",
      text: `[Lighting] ${jsonName}: ✅ loaded (${json.url ?? "json"}${count})`
    });

  } else {

    lines.push({
      level: "warn",
      text:
        `[Lighting] ${jsonName}: ❌ failed — ` +
        `${json?.reason ?? "not loaded"}`
    });
  }

  if (legacy) {

    lines.push(
      legacy.ok
        ? {
            level: "log",
            text:
              `[Lighting] ${legacy.name}: ✅ loaded as legacy ` +
              `environment (${legacy.url})`
          }
        : {
            level: "warn",
            text:
              `[Lighting] ${legacy.name}: ❌ failed — ` +
              `${legacy.reason ?? "not loaded"}`
          }
    );
  }

  lines.push({
    level: mode === LIGHTING_MODE.FALLBACK ? "warn" : "log",
    text: `[Lighting] Active mode: ${MODE_LABEL[mode]}`
  });

  return lines;
}

export function printLightingReport(report, sink = console) {

  for (const { level, text } of report) {

    (sink[level] ?? sink.log).call(sink, text);
  }
}
