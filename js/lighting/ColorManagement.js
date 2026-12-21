/* =========================================
   PHATARIAN — lighting/ColorManagement.js

   Tái tạo Color Management của Blender trên
   WebGPURenderer: tone mapping + exposure.

   Đây là nơi DUY NHẤT ghi:
     renderer.toneMapping
     renderer.toneMappingExposure

   → Không có việc áp dụng Exposure hai lần, và
     LightingLoader không ghi đè exposure.

   Lưu ý trung thực: Three.js AgX và Blender AgX
   là hai bản triển khai khác nhau. Dùng chung tên
   KHÔNG có nghĩa là cho kết quả giống hệt. Cần
   một bước hiệu chuẩn bằng render tham chiếu.
========================================= */

import * as THREE from "three/webgpu";


/* =========================================
   1. VIEW TRANSFORM MAP
========================================= */

/*
  exact = false  → chỉ là xấp xỉ gần nhất, sẽ log.
*/
const VIEW_TRANSFORMS = {

  "AgX": {
    mapping: "AgXToneMapping",
    exact: false,
    note:
      "Three.js AgX ≈ Blender AgX " +
      "(cùng họ, không giống từng pixel)"
  },

  "Khronos PBR Neutral": {
    mapping: "NeutralToneMapping",
    exact: true
  },

  "Standard": {
    mapping: "NoToneMapping",
    exact: true
  },

  "Raw": {
    mapping: "NoToneMapping",
    exact: false,
    note: "Raw → NoToneMapping (vẫn có sRGB OETF)"
  },

  "Filmic": {
    mapping: "ACESFilmicToneMapping",
    exact: false,
    note: "Filmic → ACESFilmic (xấp xỉ)"
  },

  "ACES": {
    mapping: "ACESFilmicToneMapping",
    exact: false,
    note: "ACES → ACESFilmic (xấp xỉ)"
  }

};

const DEFAULT_TRANSFORM = "AgX";

/* Chỉ để chống NaN/Infinity, không phải giới hạn
   nghệ thuật: ±10 stop. */
const MIN_EXPOSURE = 2 ** -10;
const MAX_EXPOSURE = 2 ** 10;

const NO_LOOK = new Set([
  "",
  "none",
  "agx - none",
  "filmic - none"
]);


/* =========================================
   2. PURE RESOLVER
========================================= */

/*
  Blender Exposure là số stop:
    Exposure_three = 2 ^ Exposure_blender
*/
export function exposureToThree(stops) {

  const value = Number(stops);

  if (!Number.isFinite(value)) return 1;

  return Math.min(
    MAX_EXPOSURE,
    Math.max(MIN_EXPOSURE, 2 ** value)
  );
}

/*
  Trả về { mapping, exposure, exact, notes } từ
  khối "colorManagement" của JSON. Không phụ thuộc
  renderer nên test được trong Node.
*/
export function resolveColorManagement(source) {

  const cm = source && typeof source === "object"
    ? source
    : {};

  const notes = [];

  const requested =
    typeof cm.view_transform === "string" &&
    cm.view_transform
      ? cm.view_transform
      : DEFAULT_TRANSFORM;

  let transform = VIEW_TRANSFORMS[requested];

  let exact = true;

  if (!transform) {

    notes.push(
      `View Transform "${requested}" không có ` +
      `tương đương → dùng ${DEFAULT_TRANSFORM}`
    );

    transform = VIEW_TRANSFORMS[DEFAULT_TRANSFORM];

    exact = false;
  }

  if (transform.note) notes.push(transform.note);

  if (!transform.exact) exact = false;

  const look = String(cm.look ?? "None")
    .trim()
    .toLowerCase();

  if (!NO_LOOK.has(look)) {

    notes.push(
      `Look "${cm.look}" bị bỏ qua ` +
      `(Three.js không có tương đương)`
    );

    exact = false;
  }

  const gamma = Number(cm.gamma);

  if (Number.isFinite(gamma) && gamma !== 1) {

    notes.push(
      `Gamma ${gamma} bị bỏ qua ` +
      `(chỉ hỗ trợ Gamma = 1)`
    );

    exact = false;
  }

  return {

    requested,

    mapping: transform.mapping,

    exposureStops: Number(cm.exposure) || 0,

    exposure: exposureToThree(cm.exposure ?? 0),

    exact,

    notes

  };
}


/* =========================================
   3. RENDERER BINDING
========================================= */

export class ColorManagement {

  constructor(renderer, { fallbackExposure = 1 } = {}) {

    this.renderer = renderer;

    this.fallbackExposure = fallbackExposure;

    this.state = {
      source: "initial"
    };

  }

  /* Trạng thái mặc định của rig JS: AgX + LOOK.exposure */
  applyFallback(exposure = this.fallbackExposure) {

    this.renderer.toneMapping = THREE.AgXToneMapping;

    this.renderer.toneMappingExposure =
      Math.min(
        MAX_EXPOSURE,
        Math.max(MIN_EXPOSURE, Number(exposure) || 1)
      );

    this.state = {
      source: "fallback",
      mapping: "AgXToneMapping",
      exposure: this.renderer.toneMappingExposure
    };

    return this.state;
  }

  /* Áp dụng khối colorManagement của JSON. */
  apply(source) {

    const resolved = resolveColorManagement(source);

    this.renderer.toneMapping =
      THREE[resolved.mapping] ??
      THREE.AgXToneMapping;

    this.renderer.toneMappingExposure =
      resolved.exposure;

    this.state = {
      source: "json",
      ...resolved
    };

    return this.state;
  }

  /* Dùng cho debug controls: vẫn qua một cổng ghi. */
  setExposure(value) {

    if (!Number.isFinite(value)) return;

    this.renderer.toneMappingExposure = Math.min(
      MAX_EXPOSURE,
      Math.max(MIN_EXPOSURE, value)
    );

    this.state = {
      ...this.state,
      exposure: this.renderer.toneMappingExposure
    };
  }

  describe() {

    const s = this.state;

    if (s.source !== "json") {

      return (
        `Color: AgX, exposure ${s.exposure ?? "?"} ` +
        `(fallback)`
      );
    }

    return (
      `Color: ${s.requested} → ${s.mapping}, ` +
      `exposure 2^${s.exposureStops} = ` +
      `${s.exposure.toFixed(4)}` +
      (s.exact ? "" : " [xấp xỉ]")
    );
  }

}
