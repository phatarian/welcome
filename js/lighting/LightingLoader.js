/* =========================================
   PHATARIAN — lighting/LightingLoader.js

   Pipeline (hero_lighting.json → Three.js):

     Initialize Scene
        └ Fetch JSON ── lỗi ─────────────┐
            └ Validate (từng entry) ─ lỗi ┤→ JS Fallback
                └ Convert + Create lights  │
                    └ Lighting Group       │
                        └ Shadows          │
                            └ Color Mgmt   │
                                └ TẮT rig JS cũ (cuối cùng)

   Quy tắc quan trọng: rig JS cũ chỉ bị tắt SAU
   khi toàn bộ rig JSON đã khởi tạo thành công.
   Không tắt ngay khi bắt đầu fetch.
========================================= */

import * as THREE from "three/webgpu";

import {
  SUPPORTED_TYPES,
  COORDINATE_SYSTEMS,
  convertLight
} from "./LightConverter.js";

import {
  enableRectAreaLights,
  createLight,
  createLightingGroup,
  LightingRig
} from "./LightFactory.js";


export class LightingError extends Error {

  constructor(message) {

    super(message);

    this.name = "LightingError";
  }
}


/* =========================================
   1. FETCH
========================================= */

/*
  Thử lần lượt từng URL. Trả về URL đầu tiên cho ra
  JSON hợp lệ về cú pháp. Nếu tất cả lỗi, ném
  LightingError với lý do cụ thể của từng URL.
*/
export async function fetchLightingJSON(
  urls,
  { timeoutMs = 9000, fetchImpl = globalThis.fetch } = {}
) {

  const list = Array.isArray(urls) ? urls : [urls];

  const failures = [];

  for (const url of list) {

    const controller = new AbortController();

    const timer = setTimeout(
      () => controller.abort(),
      timeoutMs
    );

    try {

      const response = await fetchImpl(url, {
        signal: controller.signal,
        cache: "no-cache"
      });

      if (!response.ok) {

        failures.push(
          `HTTP ${response.status} ${url}`
        );

        continue;
      }

      const text = await response.text();

      try {

        return { json: JSON.parse(text), url };

      } catch (error) {

        failures.push(
          `JSON syntax error (${error.message}) ${url}`
        );
      }

    } catch (error) {

      failures.push(
        error?.name === "AbortError"
          ? `timeout ${timeoutMs}ms ${url}`
          : `${error?.message || error} ${url}`
      );

    } finally {

      clearTimeout(timer);
    }
  }

  throw new LightingError(
    `Cannot load lighting JSON — ${failures.join(" | ")}`
  );
}


/* =========================================
   2. VALIDATE
========================================= */

const isNumber = value =>
  typeof value === "number" && Number.isFinite(value);

const isVector = (value, length) =>
  Array.isArray(value) &&
  value.length >= length &&
  value.slice(0, length).every(isNumber);

/*
  Kiểm tra MỘT entry. Trả về chuỗi lý do nếu không
  hợp lệ, hoặc null.

  Trường bắt buộc theo loại (spec 3.4.1):
    POINT  position, color, energy
    SPOT   position, color, energy, spot_size, spot_blend
    SUN    direction|quaternion, color, energy
    AREA   position, quaternion, color, energy, size, shape
           (size_y với shape hai chiều)
*/
export function validateEntry(entry) {

  if (!entry || typeof entry !== "object") {

    return "entry is not an object";
  }

  const type = String(entry.type || "").toUpperCase();

  if (!SUPPORTED_TYPES.includes(type)) {

    return `unsupported type "${entry.type}"`;
  }

  if (!isVector(entry.color, 3)) {

    return "missing/invalid color [r,g,b]";
  }

  if (entry.color.slice(0, 3).some(v => v < 0)) {

    return "color has negative component";
  }

  if (!isNumber(entry.energy) || entry.energy < 0) {

    return "missing/invalid energy (finite, ≥ 0)";
  }

  const needsPosition = type !== "SUN";

  if (needsPosition && !isVector(entry.position, 3)) {

    return "missing/invalid position [x,y,z]";
  }

  if (entry.position !== undefined && !isVector(entry.position, 3)) {

    return "invalid position [x,y,z]";
  }

  const hasQuaternion = isVector(entry.quaternion, 4);

  const hasDirection = isVector(entry.direction, 3);

  if (
    entry.quaternion !== undefined &&
    !hasQuaternion
  ) return "invalid quaternion [x,y,z,w]";

  if (hasQuaternion) {

    const length = Math.hypot(...entry.quaternion.slice(0, 4));

    if (!(length > 1e-6)) return "zero-length quaternion";
  }

  if (type === "SUN" && !hasQuaternion && !hasDirection) {

    return "SUN needs direction or quaternion";
  }

  if (type === "SPOT") {

    if (
      !isNumber(entry.spot_size) ||
      entry.spot_size <= 0 ||
      entry.spot_size > Math.PI + 1e-6
    ) return "missing/invalid spot_size (radians, 0–π]";

    if (
      !isNumber(entry.spot_blend) ||
      entry.spot_blend < 0 ||
      entry.spot_blend > 1
    ) return "missing/invalid spot_blend [0–1]";

    if (!hasQuaternion && !hasDirection) {

      return "SPOT needs quaternion or direction";
    }
  }

  if (type === "AREA") {

    if (!hasQuaternion) return "AREA needs quaternion (rotation)";

    if (!isNumber(entry.size) || entry.size <= 0) {

      return "missing/invalid size";
    }

    const shape = String(entry.shape || "").toUpperCase();

    if (!shape) return "missing shape";

    const twoDimensional =
      shape === "RECTANGLE" || shape === "ELLIPSE";

    if (
      twoDimensional &&
      (!isNumber(entry.size_y) || entry.size_y <= 0)
    ) return `shape ${shape} needs size_y`;
  }

  return null;
}

/*
  Kiểm tra toàn bộ tài liệu rồi quy đổi từng entry
  hợp lệ. Ném LightingError cho các lỗi buộc phải
  dùng fallback.
*/
export function validateLightingJSON(json) {

  if (!json || typeof json !== "object" || Array.isArray(json)) {

    throw new LightingError("JSON root is not an object");
  }

  if (json.version !== undefined && json.version !== 1) {

    throw new LightingError(
      `Unsupported schema version ${json.version} (expected 1)`
    );
  }

  if (!Array.isArray(json.lights)) {

    throw new LightingError(
      'Missing required field "lights" (array)'
    );
  }

  if (json.lights.length === 0) {

    throw new LightingError('"lights" is empty');
  }

  const coordinateSystem =
    json.meta?.coordinate_system ?? "Y_UP";

  if (!COORDINATE_SYSTEMS.includes(coordinateSystem)) {

    throw new LightingError(
      `Unknown meta.coordinate_system "${coordinateSystem}"`
    );
  }

  const lights = [];

  const skipped = [];

  json.lights.forEach((entry, index) => {

    const label = entry?.name || `#${index}`;

    const problem = validateEntry(entry);

    if (problem) {

      skipped.push({ name: label, reason: problem });

      return;
    }

    try {

      const record = convertLight(
        {
          ...entry,
          type: String(entry.type).toUpperCase(),
          name: entry.name || `Light_${index}`
        },
        { coordinateSystem }
      );

      if (!(record.intensity > 0)) {

        skipped.push({
          name: label,
          reason: "zero energy (no contribution)"
        });

        return;
      }

      lights.push({ record });

    } catch (error) {

      skipped.push({
        name: label,
        reason: `conversion failed: ${error.message}`
      });
    }
  });

  if (!lights.length) {

    throw new LightingError(
      "No valid light entries — " +
      skipped.map(s => `${s.name}: ${s.reason}`).join("; ")
    );
  }

  return {

    lights,

    skipped,

    coordinateSystem,

    colorManagement: json.colorManagement ?? null,

    meta: json.meta ?? null
  };
}


/* =========================================
   3. LOADER
========================================= */

export class LightingLoader {

  /*
    scene, renderer
    colorManagement   ColorManagement
    shadowManager     ShadowManager
    fallback          LightingFallback
    LOOK, LOGO        cấu hình
    urls              [url, ...] (thử lần lượt)
    getFit            () => Promise<{ center, scale }>
    getPortraitScale  () => number
  */
  constructor(options) {

    Object.assign(this, options);

    this.rig = null;

  }

  /* Gỡ hoàn toàn rig JSON (idempotent). Không đụng tới
     rig JS dự phòng. */
  dispose() {

    if (this.rig) {

      this.rig.dispose();

      this.rig = null;
    }
  }

  async load() {

    /* Khởi tạo lại: không bao giờ có hai Lighting Group. */

    this.dispose();

    const { LOOK, LOGO } = this;

    try {

      if (!LOOK.useImportedLighting) {

        throw new LightingError(
          "imported lighting disabled " +
          "(LOOK.useImportedLighting = false)"
        );
      }

      /* Rig JS vẫn đang sáng trong suốt quá trình này. */

      const [{ json, url }, fit] = await Promise.all([

        fetchLightingJSON(this.urls),

        this.getFit()

      ]);

      const parsed = validateLightingJSON(json);

      const needsArea = parsed.lights.some(
        ({ record }) => record.type === "AREA"
      );

      const areaSupport = needsArea
        ? await enableRectAreaLights(this.renderer)
        : null;

      const entries = parsed.lights.map(
        ({ record }) => createLight(record, areaSupport)
      );

      const group = createLightingGroup(entries);

      const rig = new LightingRig({
        group,
        entries,
        fit,
        logoY: LOGO.y
      });

      this.rig = rig;

      this.scene.add(group);

      this.#sync(rig);

      const center = new THREE.Vector3(0, LOGO.y, 0);

      const shadow = this.shadowManager.select(
        entries,
        center
      );

      this.colorManagement.apply(parsed.colorManagement);

      /* ĐÃ THÀNH CÔNG → mới tắt rig JS cũ. */

      this.fallback.deactivate();

      const result = {

        source: "json",

        url,

        rig,

        entries,

        parsed,

        shadowLight: shadow.entry?.light ?? null,

        shadowEntry: shadow.entry,

        ranking: shadow.ranking
      };

      this.#reportSuccess(result);

      return result;

    } catch (error) {

      this.dispose();

      this.fallback.activate();

      this.colorManagement.applyFallback(LOOK.exposure);

      const reason =
        error instanceof Error
          ? error.message
          : String(error);

      console.warn(
        "⚠️ Lighting: fallback JS\n" +
        `Reason: ${reason}`
      );

      return {

        source: "fallback",

        reason,

        rig: null,

        entries: [],

        shadowLight: this.fallback.key
      };
    }
  }

  /* Áp scale hiện tại của logo vào rig. */
  #sync(rig) {

    rig.update({

      portraitScale: this.getPortraitScale(),

      lightingScale: this.LOOK.lightingScale,

      compensateModelScale: this.LOOK.compensateModelScale
    });
  }

  #reportSuccess({ entries, parsed, shadowEntry, url }) {

    try {

      console.log(
        "✅ Lighting: hero_lighting.json loaded"
      );

      console.table(
        entries.map(entry => ({

          Name: entry.name,

          Type: entry.type,

          "Converted Intensity": Number(
            (
              entry.base * this.LOOK.lightingScale
            ).toFixed(4)
          ),

          Unit: entry.unit,

          "Applied (scene)": Number(
            entry.light.intensity.toFixed(4)
          ),

          Three: entry.mapping,

          Shadow: entry.light.castShadow ? "yes" : "no"
        }))
      );

      for (const entry of entries) {

        for (const note of entry.notes) {

          console.info(`Lighting: ${entry.name} — ${note}`);
        }
      }

      for (const item of parsed.skipped) {

        console.warn(
          `Lighting: skipped "${item.name}" — ${item.reason}`
        );
      }

      console.log(
        this.colorManagement.describe()
      );

      for (const note of this.colorManagement.state.notes ?? []) {

        console.info(`Color: ${note}`);
      }

      console.log(
        `Lighting scale: ${this.LOOK.lightingScale}` +
        ` | Shadow caster: ` +
        `${shadowEntry ? shadowEntry.name : "none"}` +
        ` | Source: ${url}`
      );

    } catch (error) {

      console.warn("Lighting: report failed", error);
    }
  }

}
