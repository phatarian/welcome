/* =========================================
   PHATARIAN — lighting/LightFactory.js

   Tạo đối tượng Three.js từ bản ghi đã quy đổi
   (LightConverter.convertLight) và quản lý
   "Imported Lighting Group".

   Blender      Three.js
   POINT    →   THREE.PointLight
   SPOT     →   THREE.SpotLight
   SUN      →   THREE.DirectionalLight
   AREA     →   THREE.RectAreaLight
                (hoặc SpotLight xấp xỉ, có log)
========================================= */

import * as THREE from "three/webgpu";


/* =========================================
   1. RECT AREA LIGHT CAPABILITY

   WebGPURenderer (r178) KHÔNG dùng
   RectAreaLightUniformsLib của WebGLRenderer.
   Nó dùng hệ node:

     THREE.RectAreaLightNode.setLTC(
       RectAreaLightTexturesLib.init()
     )

   Hàm này kiểm tra thực tế, không giả định.
========================================= */

const capabilityCache = new WeakMap();

export function enableRectAreaLights(renderer) {

  const key = renderer || capabilityCache;

  if (capabilityCache.has(key)) {

    return capabilityCache.get(key);
  }

  const task = (async () => {

    try {

      if (renderer?.isWebGLRenderer) {

        const { RectAreaLightUniformsLib } =
          await import(
            "three/addons/lights/" +
            "RectAreaLightUniformsLib.js"
          );

        RectAreaLightUniformsLib.init();

        return {
          supported: true,
          backend: "WebGLRenderer (UniformsLib)"
        };
      }

      if (
        typeof THREE.RectAreaLight !== "function" ||
        typeof THREE.RectAreaLightNode?.setLTC !==
          "function"
      ) {

        return {
          supported: false,
          backend: "none",
          reason:
            "THREE.RectAreaLightNode.setLTC " +
            "không tồn tại trong bản Three.js này"
        };
      }

      const { RectAreaLightTexturesLib } =
        await import(
          "three/addons/lights/" +
          "RectAreaLightTexturesLib.js"
        );

      THREE.RectAreaLightNode.setLTC(
        RectAreaLightTexturesLib.init()
      );

      return {
        supported: true,
        backend: "WebGPURenderer (LTC textures)"
      };

    } catch (error) {

      return {
        supported: false,
        backend: "none",
        reason:
          error instanceof Error
            ? error.message
            : String(error)
      };
    }

  })();

  capabilityCache.set(key, task);

  return task;
}


/* =========================================
   2. CREATE LIGHTS
========================================= */

const linearColor = ([r, g, b]) =>
  new THREE.Color().setRGB(
    r,
    g,
    b,
    THREE.LinearSRGBColorSpace
  );

function place(light, record) {

  light.position.fromArray(record.position);

  light.quaternion.fromArray(record.quaternion);

}

/* Target của Spot/Directional nằm trong cùng Group,
   cùng không gian nguồn (Y-up của model). */
function aim(light, record) {

  light.target.position
    .fromArray(record.position)
    .add(
      new THREE.Vector3().fromArray(record.direction)
    );

}

/*
  Tạo một đèn. Trả về entry:

  {
    name, type, light, target?,
    base,              cường độ đã quy đổi (chưa nhân scale)
    unit,
    distanceDependent,
    size?,             { width, height } không gian nguồn
    canCastShadow,
    mapping,           mô tả loại Three.js đã dùng
    notes
  }
*/
export function createLight(record, areaSupport) {

  const color = linearColor(record.color);

  const entry = {

    name: record.name,

    type: record.type,

    base: record.intensity,

    unit: record.unit,

    distanceDependent: record.distanceDependent,

    canCastShadow: true,

    notes: [...record.notes],

    record

  };

  switch (record.type) {

    case "POINT": {

      /* decay = 2: bình phương nghịch đảo vật lý,
         distance = 0: không cắt tầm chiếu. */

      const light = new THREE.PointLight(
        color,
        record.intensity,
        0,
        2
      );

      place(light, record);

      entry.light = light;

      entry.mapping = "PointLight";

      break;
    }

    case "SPOT": {

      const light = new THREE.SpotLight(
        color,
        record.intensity,
        0,
        record.angle,
        record.penumbra,
        2
      );

      place(light, record);

      aim(light, record);

      entry.light = light;

      entry.target = light.target;

      entry.mapping = "SpotLight";

      break;
    }

    case "SUN": {

      const light = new THREE.DirectionalLight(
        color,
        record.intensity
      );

      place(light, record);

      aim(light, record);

      entry.light = light;

      entry.target = light.target;

      entry.mapping = "DirectionalLight";

      break;
    }

    case "AREA": {

      /* RectAreaLight không đổ bóng trong Three.js. */

      entry.canCastShadow = false;

      if (areaSupport?.supported) {

        const light = new THREE.RectAreaLight(
          color,
          record.intensity,
          record.width,
          record.height
        );

        place(light, record);

        entry.light = light;

        entry.size = {
          width: record.width,
          height: record.height
        };

        entry.mapping =
          `RectAreaLight (${areaSupport.backend})`;

        break;
      }

      /*
        Phương án thay thế khi RectAreaLight không
        dùng được: SpotLight đặt tại tâm đèn, trục
        chiếu = pháp tuyến đèn.

        Emitter Lambert có độ chói L, diện tích A cho
        cường độ I(θ) = L · A · cosθ [cd]; SpotLight
        góc 90° với penumbra = 1 có đường cong
        smoothstep theo cosθ — xấp xỉ tốt ở trường xa
        (khoảng cách ≫ kích thước đèn).
      */

      const peak = record.intensity * record.area;

      const light = new THREE.SpotLight(
        color,
        peak,
        0,
        PHOTO_HALF_PI,
        1,
        2
      );

      place(light, record);

      aim(light, record);

      entry.light = light;

      entry.target = light.target;

      entry.base = peak;

      entry.unit = "cd";

      entry.distanceDependent = true;

      entry.mapping =
        "SpotLight (xấp xỉ AREA, trường xa)";

      entry.notes.push(
        "RectAreaLight không khả dụng: " +
        (areaSupport?.reason || "không rõ lý do") +
        " → dùng SpotLight xấp xỉ"
      );

      break;
    }

    default:
      throw new Error(
        `Unsupported light type: ${record.type}`
      );
  }

  entry.light.name = record.name;

  entry.light.castShadow = false;

  entry.light.userData.phatarian = {
    type: record.type,
    unit: entry.unit
  };

  return entry;
}

const PHOTO_HALF_PI = Math.PI / 2;


/* =========================================
   3. LIGHTING RIG (Imported Lighting Group)

   Group độc lập: con trực tiếp của Scene, KHÔNG
   là con của LogoModel, nên không xoay theo logo.

   Thứ tự biến đổi bắt buộc:
     1. Chuyển hệ tọa độ  (exporter / LightConverter)
     2. Căn giữa model    (fit.center)
     3. Chuẩn hóa scale   (fit.scale → LOGO.size)
     4. Đặt đèn           (Group.position/scale)

   Đèn nằm trong không gian nguồn (Y-up của model).
   Group dùng ĐÚNG phép căn giữa + scale của model
   nên vị trí đèn không bị scale hai lần.
========================================= */

export class LightingRig {

  constructor({ group, entries, fit, logoY }) {

    this.group = group;

    this.entries = entries;

    this.fit = fit;

    this.logoY = logoY;

  }

  /*
    portraitScale: logo thu nhỏ trên màn hình hẹp.
    Tổng scale của Group  s = fit.scale · portraitScale.

    Point/Spot (độ rọi ∝ 1/d²): khoảng cách trong
    scene = s · khoảng cách trong Blender, nên nhân
    cường độ với s² để độ rọi trên logo không đổi.
    Sun (lux) và Area (nit) không phụ thuộc
    khoảng cách → không đổi.
  */
  update({
    portraitScale = 1,
    lightingScale = 1,
    compensateModelScale = true
  } = {}) {

    const s = this.fit.scale * portraitScale;

    const scale = Math.max(0, lightingScale);

    const compensation = compensateModelScale
      ? s * s
      : 1;

    this.group.scale.setScalar(s);

    this.group.position
      .set(0, this.logoY, 0)
      .addScaledVector(this.fit.center, -s);

    for (const entry of this.entries) {

      const { light } = entry;

      light.intensity =
        entry.base *
        scale *
        (entry.distanceDependent ? compensation : 1);

      /* RectAreaLight chỉ lấy phần xoay từ matrixWorld,
         nên kích thước phải scale thủ công. */

      if (entry.size) {

        light.width = entry.size.width * s;

        light.height = entry.size.height * s;
      }
    }

    this.group.updateMatrixWorld(true);

  }

  dispose() {

    for (const { light } of this.entries) {

      light.shadow?.dispose?.();

      light.dispose?.();
    }

    this.group.removeFromParent();

    this.group.clear();

    this.entries.length = 0;

  }

}

export function createLightingGroup(entries) {

  const group = new THREE.Group();

  group.name = "Imported_Lighting_Group";

  for (const entry of entries) {

    group.add(entry.light);

    if (entry.target) group.add(entry.target);
  }

  return group;

}
