/* =========================================
   PHATARIAN — lighting/LightConverter.js

   Chuyển đổi dữ liệu đèn Blender (Cycles) sang
   tham số Three.js. Module thuần (không import
   THREE, không chạm DOM) để test được bằng Node.

   Hai nhóm chuyển đổi:
     1. Hệ tọa độ   Blender Z-up  →  Three.js Y-up
     2. Đơn vị      Blender Watt   →  đơn vị của
                    renderer Three.js (cd / lux / nit)

   Nguồn công thức (đã đối chiếu source):
     • Cycles  intern/cycles/scene/light.cpp,
               kernel/light/area.h (Blender 4.0 → 5.x)
     • Three.js r178 PhysicalLightingModel:
       BRDF_Lambert = albedo / π, đèn không có hệ số
       hiệu suất phát quang (683 lm/W).
========================================= */


/* =========================================
   1. PHOTOMETRIC MODEL

   Cycles (Blender ≥ 4.0), với "Normalize" bật:

   POINT  P [W]   →  cường độ bức xạ  I = P / (4π)  [W/sr]
   SPOT   P [W]   →  như POINT (nón chỉ che sáng,
                      không gom sáng)
   SUN    S [W/m²]→  độ rọi vuông góc E = S
   AREA   P [W]   →  độ chói L = P / (π · A)  [W/(m²·sr)]
                      (A = diện tích phát sáng, m²)

   Three.js r178 (đèn "physical", Lambert = ρ/π):
   PointLight/SpotLight.intensity   = I
   DirectionalLight.intensity       = E
   RectAreaLight.intensity          = L

   → quy đổi 1:1 về số, KHÔNG nhân 683 (hiệu suất
   phát quang chỉ có trong glTF mode "Standard",
   và Three.js không chia lại).

   Công thức theo từng loại là hàm riêng bên dưới.
   Mọi hệ số tổng thể (lightingScale, bù scale model)
   được áp dụng SAU ở LightFactory/LightingRig.
========================================= */

export const PHOTOMETRY = Object.freeze({

  /* Blender Watt → W/sr (POINT, SPOT) */
  pointIntensityPerWatt: 1 / (4 * Math.PI),

  /* Sun: W/m² → độ rọi */
  sunIrradiancePerStrength: 1,

  /* Three.js SpotLight.angle tối đa */
  maxSpotHalfAngle: Math.PI / 2

});

export const SUPPORTED_TYPES = Object.freeze([
  "POINT",
  "SPOT",
  "SUN",
  "AREA"
]);

export const COORDINATE_SYSTEMS = Object.freeze([
  "Y_UP",   // JSON đã được exporter chuyển sang Y-up
  "Z_UP"    // JSON giữ nguyên tọa độ Blender
]);


/* =========================================
   2. COORDINATE CONVERSION

   Blender (Z-up, phải) → Three.js (Y-up, phải):

        C = Rx(−90°) :  (x, y, z) → (x, z, −y)

   MỘT phép biến đổi C duy nhất cho mọi dữ liệu:

   position   p' = C · p
   direction  d' = C · d
   rotation   R' = C · R

   Với R' = C · R (nhân trái) trục cục bộ của đèn
   GIỮ NGUYÊN ý nghĩa: đèn Blender phát về −Z cục
   bộ, RectAreaLight/SpotLight của Three.js cũng
   phát về −Z cục bộ, chiều rộng = trục X, chiều
   cao = trục Y. (Nhân kiểu liên hợp C·R·C⁻¹ chỉ
   đúng khi chính các trục cục bộ cũng bị đổi tên.)
========================================= */

const SQRT1_2 = Math.SQRT1_2;

/* Quaternion của C = Rx(−90°), thứ tự [x, y, z, w] */
const Q_C = Object.freeze([-SQRT1_2, 0, 0, SQRT1_2]);

export function blenderToThreeVector([x, y, z]) {

  return [x, z, -y];

}

/* Hamilton product a ⊗ b, thứ tự [x, y, z, w] */
export function multiplyQuaternions(a, b) {

  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;

  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz
  ];

}

export function normalizeQuaternion(q) {

  const length = Math.hypot(q[0], q[1], q[2], q[3]);

  if (!(length > 1e-9)) return null;

  return q.map(value => value / length);

}

/* q: quaternion thế giới của đèn trong Blender */
export function blenderToThreeQuaternion(q) {

  return normalizeQuaternion(
    multiplyQuaternions(Q_C, q)
  );

}

/* Xoay vector v bằng quaternion q [x, y, z, w] */
export function rotateVector(q, [vx, vy, vz]) {

  const [qx, qy, qz, qw] = q;

  /* t = 2 · (q.xyz × v) */
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);

  /* v' = v + w·t + q.xyz × t */
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx)
  ];

}

/* Hướng phát sáng của đèn: trục −Z cục bộ */
export function emissionDirection(q) {

  const d = rotateVector(q, [0, 0, -1]);

  const length = Math.hypot(d[0], d[1], d[2]) || 1;

  return d.map(value => value / length);

}


/* =========================================
   3. ENERGY CONVERSION
========================================= */

export function exposureFactor(stops = 0) {

  return Number.isFinite(stops)
    ? 2 ** stops
    : 1;

}

/*
  Diện tích phát sáng của đèn AREA (m²).

  Exporter đã nhân sẵn scale của object vào
  size / size_y (giống Cycles: |axis·size|).

  DISK / ELLIPSE: Three.js chỉ có hình chữ nhật →
  dùng hình chữ nhật CÙNG DIỆN TÍCH với hình elip
  (π/4 · sx · sy) để giữ nguyên công suất.
*/
export function areaGeometry(light) {

  const sx = Number(light.size);

  const sy = Number.isFinite(Number(light.size_y))
    ? Number(light.size_y)
    : sx;

  const shape = String(
    light.shape || "RECTANGLE"
  ).toUpperCase();

  const round = shape === "DISK" || shape === "ELLIPSE";

  const area = round
    ? Math.PI / 4 * sx * sy
    : sx * sy;

  const notes = [];

  let width = sx;
  let height = sy;

  if (round) {

    const k = Math.sqrt(Math.PI) / 2;

    width = sx * k;
    height = sy * k;

    notes.push(
      `${shape} → hình chữ nhật cùng diện tích ` +
      `(${width.toFixed(3)} × ${height.toFixed(3)})`
    );
  }

  return { area, width, height, shape, notes };

}

/*
  Trả về { intensity, unit, notes } cho đèn Blender.

  "normalize = false" trong Blender (Light ▸
  Normalize) đổi cách Cycles chia diện tích, xem
  intern/cycles/scene/light.cpp.
*/
export function convertEnergy(light) {

  const type = light.type;

  const energy = Number(light.energy);

  const exposure = exposureFactor(light.exposure ?? 0);

  const normalize = light.normalize !== false;

  const notes = [];

  const strength = energy * exposure;

  switch (type) {

    case "POINT":
    case "SPOT": {

      /*
        normalize:    L = P / (4π r²) / π,  I = L · π r² = P / 4π
        un-normalize: L = P / π,            I = L · π r² = P · r²
      */

      let intensity =
        strength * PHOTOMETRY.pointIntensityPerWatt;

      if (!normalize) {

        const radius = Number(light.radius) || 0;

        intensity = strength * radius * radius;

        notes.push(
          "normalize=false: I = P · r²"
        );
      }

      return { intensity, unit: "cd", notes };
    }

    case "SUN": {

      /*
        normalize:    E = S
        un-normalize: E = S · Ω,  Ω = π·sin²(angle/2)
      */

      let intensity =
        strength * PHOTOMETRY.sunIrradiancePerStrength;

      if (!normalize) {

        const angle = Number(light.angle) || 0;

        const solid = angle > 0
          ? Math.PI * Math.sin(angle / 2) ** 2
          : 1;

        intensity = strength * solid;

        notes.push(
          "normalize=false: E = S · Ω"
        );
      }

      return { intensity, unit: "W/m²", notes };
    }

    case "AREA": {

      const { area } = areaGeometry(light);

      /*
        normalize:    L = P / (π · A)
        un-normalize: L = P / π
      */

      const intensity = normalize
        ? strength / (Math.PI * area)
        : strength / Math.PI;

      if (!normalize) {
        notes.push("normalize=false: L = P / π");
      }

      return { intensity, unit: "nit", notes };
    }

    default:
      throw new Error(`Unsupported light type: ${type}`);
  }
}


/* =========================================
   4. SPOT CONE

   Cycles: smoothstep((cosθ − cos(a)) /
           ((1 − cos(a)) · blend)),  a = size / 2
   Three:  smoothstep(cos(a), cos(a·(1−penumbra)), cosθ)

   Hai dạng cùng là smoothstep tuyến tính theo cosθ,
   nên giải chính xác penumbra thay vì dùng xấp xỉ
   theo góc.
========================================= */

export function convertSpotCone(light) {

  const notes = [];

  let half = Number(light.spot_size) / 2;

  if (half > PHOTOMETRY.maxSpotHalfAngle) {

    half = PHOTOMETRY.maxSpotHalfAngle;

    notes.push("spot_size > 180° → kẹp 180°");
  }

  const blend = Math.min(
    1,
    Math.max(0, Number(light.spot_blend) || 0)
  );

  const cosHalf = Math.cos(half);

  const innerCos = cosHalf + (1 - cosHalf) * blend;

  const inner = Math.acos(Math.min(1, innerCos));

  const penumbra = half > 0
    ? 1 - inner / half
    : 0;

  return {
    angle: half,
    penumbra: Math.min(1, Math.max(0, penumbra)),
    notes
  };

}


/* =========================================
   5. FULL LIGHT CONVERSION
========================================= */

/*
  light: một entry của hero_lighting.json
  options.coordinateSystem: "Y_UP" | "Z_UP"

  Trả về bản ghi trung gian (không phụ thuộc
  THREE) — LightFactory dùng bản ghi này để tạo
  đối tượng Three.js.
*/
export function convertLight(
  light,
  { coordinateSystem = "Y_UP" } = {}
) {

  if (!COORDINATE_SYSTEMS.includes(coordinateSystem)) {

    throw new Error(
      `Unknown coordinate system "${coordinateSystem}"`
    );
  }

  const fromBlender = coordinateSystem === "Z_UP";

  const notes = [];

  /* ---- transform ---- */

  const rawPosition = Array.isArray(light.position)
    ? light.position
    : [0, 0, 0];

  const position = fromBlender
    ? blenderToThreeVector(rawPosition)
    : rawPosition.slice(0, 3);

  let quaternion = null;

  if (Array.isArray(light.quaternion)) {

    quaternion = normalizeQuaternion(
      light.quaternion.slice(0, 4)
    );

    if (quaternion && fromBlender) {

      quaternion = blenderToThreeQuaternion(quaternion);
    }

  } else if (Array.isArray(light.direction)) {

    /* Chỉ có hướng chiếu: dựng quaternion tối thiểu
       đưa −Z cục bộ về hướng đó. */

    const dir = fromBlender
      ? blenderToThreeVector(light.direction)
      : light.direction;

    quaternion = quaternionFromEmission(dir);
  }

  if (!quaternion) quaternion = [0, 0, 0, 1];

  const direction = emissionDirection(quaternion);

  /* ---- color (Linear RGB) ---- */

  const color = light.color.slice(0, 3);

  /* ---- energy ---- */

  const energy = convertEnergy(light);

  notes.push(...energy.notes);

  const record = {

    name: light.name,

    type: light.type,

    position,

    quaternion,

    direction,

    color,

    intensity: energy.intensity,

    unit: energy.unit,

    /* Point/Spot: độ rọi ∝ 1/d² nên phụ thuộc scale */
    distanceDependent:
      light.type === "POINT" ||
      light.type === "SPOT",

    notes

  };

  if (light.type === "SPOT") {

    const cone = convertSpotCone(light);

    record.angle = cone.angle;

    record.penumbra = cone.penumbra;

    notes.push(...cone.notes);
  }

  if (light.type === "AREA") {

    const geometry = areaGeometry(light);

    record.width = geometry.width;

    record.height = geometry.height;

    record.shape = geometry.shape;

    record.area = geometry.area;

    notes.push(...geometry.notes);

    if (
      Number.isFinite(Number(light.spread)) &&
      Number(light.spread) < Math.PI - 1e-3
    ) {

      notes.push(
        "spread < 180° không có trong RectAreaLight " +
        "(Lambert) — hướng phát được giữ nguyên, " +
        "độ tập trung thì không"
      );
    }
  }

  return record;
}

/* Quaternion nhỏ nhất đưa −Z về hướng dir */
export function quaternionFromEmission(dir) {

  const length = Math.hypot(dir[0], dir[1], dir[2]);

  if (!(length > 1e-9)) return [0, 0, 0, 1];

  const [dx, dy, dz] = dir.map(v => v / length);

  /* từ (0,0,−1) tới d: trục = (0,0,−1) × d */
  const ax = 0 * dz - (-1) * dy;
  const ay = (-1) * dx - 0 * dz;
  const az = 0;

  const dot = -dz;

  if (dot < -0.999999) {

    /* ngược hướng: xoay 180° quanh trục Y */
    return [0, 1, 0, 0];
  }

  return normalizeQuaternion([ax, ay, az, 1 + dot]);

}


/* =========================================
   6. SHADOW RANKING HELPER

   Độ rọi hiệu dụng lên một điểm (lux-tương-đương)
   dùng để chọn đèn đổ bóng mạnh nhất. Cường độ
   candela và lux không so sánh trực tiếp được
   với nhau, nên quy cả hai về độ rọi.
========================================= */

export function illuminanceAt(
  record,
  intensity,
  point
) {

  if (record.type === "SUN") return intensity;

  const dx = point[0] - record.position[0];
  const dy = point[1] - record.position[1];
  const dz = point[2] - record.position[2];

  const d2 = Math.max(dx * dx + dy * dy + dz * dz, 1e-6);

  let factor = 1;

  if (record.type === "SPOT") {

    const d = Math.sqrt(d2);

    const cosine =
      (dx * record.direction[0] +
       dy * record.direction[1] +
       dz * record.direction[2]) / d;

    if (cosine <= Math.cos(record.angle)) return 0;

    factor = cosine;
  }

  return intensity * factor / d2;

}
