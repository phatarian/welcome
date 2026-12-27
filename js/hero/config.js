/* =========================================
   PHATARIAN — hero/config.js
   Toàn bộ thông số chỉnh được của Hero (WebGPU).

   MỤC LỤC
     01  ASSETS             đường dẫn file (model, đèn, HDRI, texture)
     02  HERO               kích thước, quỹ đạo, tốc độ, emissive, HDRI
     03  FONT               cỡ chữ Hero
     04  PERF               pixel ratio, khử răng cưa, FPS
     05  SUBMODEL_MATERIAL  material dùng chung của sub-model
     06  LOOK               exposure, đèn, xoay logo, lookdev
     07  BLOOM              quầng sáng của Emissive
     08  INERTIA            quán tính khi kéo logo
     09  SHADOW             bóng đổ
     10  CAMERA, LOGO, ORBIT, MODES
     11  Hàm tiện ích (không cần chỉnh)

   CÁCH DÙNG
   • Sửa số ở đây rồi tải lại trang (Ctrl/Cmd + Shift + R).
   • Thêm ?lookdev vào URL để có window.PHATARIAN trong DevTools
     và chỉnh trực tiếp một số thông số.
   • "Hệ số nhân": 1 = giữ nguyên, 1.2 = +20%, 0.8 = −20%.
   • Ảnh hưởng hiệu năng được ghi rõ ở dòng "FPS:" / "Tải:".
========================================= */

import * as THREE from "three/webgpu";


/* =========================================
   01. ASSETS
   Mỗi mảng là danh sách URL thử theo thứ tự: URL đầu lỗi
   thì thử URL sau. Cục bộ (cùng máy chủ với trang) đứng
   trước vì nhanh hơn; GitHub raw chỉ là dự phòng.
========================================= */

/* Repo GitHub dùng cho URL dự phòng ("tên-user/tên-repo"). */
export const REPO = "phatarian/welcome";

/* Nhánh của repo. */
export const BRANCH = "main";

/* Một GLB chứa mọi sub-model; mỗi object cấp cao nhất là một
   sub-model, thêm/bớt object không cần sửa code. */
export const SUB_MODEL = "asset/models/logo/software_logo.glb";

/* Mã hoá từng đoạn đường dẫn (tên file có dấu cách, ký tự lạ). */
export const encodePath = path =>
  path.split("/").map(encodeURIComponent).join("/");

/* URL GitHub raw của một file trong repo. */
export const rawURL = path =>
  `https://raw.githubusercontent.com/${REPO}/` +
  `${encodeURIComponent(BRANCH)}/${encodePath(path)}`;

/* [cục bộ, GitHub raw] */
const sources = path => [
  new URL(path, document.baseURI).href,
  rawURL(path)
];

export const ASSETS = {

  /* Logo chính. Đổi tên/đường dẫn thì sửa cả thẻ
     <link rel="preload"> trong index.html để không tải hai lần. */
  logo: sources("asset/models/LogoModel.glb"),

  /* Sub-model quay quanh logo. */
  submodels: sources(SUB_MODEL),

  /* Đèn xuất từ Blender (scripts/blender/export_lighting.py).
     Lỗi cả hai URL → dùng rig JS key/fill/rim (mục 06). */
  lighting: sources("asset/lighting/hero_lighting.json"),

  /* HDRI môi trường (EXR): ánh sáng nền + phản chiếu, không
     hiển thị làm nền. Được tải song song, KHÔNG chặn Hero hiện
     ra (trừ khi đèn JSON lỗi).
     Tải: file nặng nhất của Hero, nên giữ ở 1K (1024×512) và
     nén càng nhỏ càng tốt. */
  hdri: sources("asset/hdri/hero_hdri.exr"),

  /* Texture dùng chung của mọi sub-model (xem mục 05).
       baseColor  RGB: Base Color (cũng là màu Emissive) · A: Alpha
       orm        R: AO · G: Roughness · B: Metallic
     Thiếu baseColor → sub-model giữ material trong GLB. */
  textures: {
    baseColor: sources("asset/textures/software_logo_master_BC.webp"),
    orm: sources("asset/textures/software_logo_master_ORM.webp")
  }
};


/* =========================================
   02. HERO — THAM SỐ 3D CHÍNH
========================================= */

export const HERO = {

  /* Kích thước logo chính (hệ số nhân lên LOGO.size). Đèn JSON đi
     theo model nên độ sáng không đổi. Cần tải lại trang. */
  heroScale: 1,

  /* Kích thước sub-model (hệ số nhân). */
  submodelScale: 1,

  /* Độ sáng ở chế độ "Default + Emissive" của sub-model.
     0 = tắt, 1 = đúng màu texture, 2 = sáng gấp đôi.
     Quyết định luôn độ chói của bloom quanh sub-model.
     DevTools: PHATARIAN.setSubmodelEmissive(v) */
  submodelEmissiveIntensity: 1,

  /* Độ rộng quỹ đạo (hệ số nhân cho cả ngang, dọc, sâu). */
  orbitDiameter: 1,

  /* Tốc độ quay quanh quỹ đạo và tự xoay của sub-model
     (hệ số nhân). 0 = đứng yên. */
  submodelSpeed: 1,

  /* Cường độ HDRI (scene.environmentIntensity). 0 = tắt.
     Khoảng hợp lý 0–3. DevTools: PHATARIAN.setEnvironment(v) */
  hdriIntensity: 0.4,

  /* Góc xoay HDRI quanh trục Y, đơn vị ĐỘ (đổi hướng phản chiếu).
     DevTools: PHATARIAN.setHDRRotation(độ) */
  hdriRotation: 0
};


/* =========================================
   03. FONT — CỠ CHỮ HERO
   Giá trị: số (px) · chuỗi CSS ("clamp(36px, 8vw, 100px)")
   · null (dùng mặc định trong CSS).
   Nhóm *Mobile áp dụng khi màn hình ≤ 650px.
========================================= */

export const FONT = {

  /* Hệ số nhân cho TẤT CẢ cỡ chữ Hero. */
  scale: 1,

  /* Tên PHATARIAN (h1). */
  titleSize: "clamp(36px, 8vw, 100px)",
  titleSizeMobile: "clamp(27px, 9.5vw, 65px)",

  /* Tagline trên tên: "3D Artist". */
  eyebrowSize: 14,
  eyebrowSizeMobile: 12,

  /* Tagline dưới tên: "Vehicle · Hard Surface · Tools". */
  subtitleSize: 14,
  subtitleSizeMobile: 12
};


/* =========================================
   04. PERF — HIỆU NĂNG
   Chi phí GPU chủ yếu tỉ lệ với số pixel render.
========================================= */

export const PERF = {

  /* Trần devicePixelRatio trên desktop. FPS: tăng lên 2 nét hơn
     nhưng tốn gần 1.8 lần số pixel so với 1.5. */
  maxPixelRatio: 1.5,

  /* Trần devicePixelRatio khi màn hình ≤ 650px hoặc cảm ứng. */
  mobileMaxPixelRatio: 1.25,

  /* Khử răng cưa (MSAA). FPS: false nhanh hơn, viền thô hơn. */
  antialias: true,

  /* In FPS ra console. Ghi đè bằng ?fps=on / ?fps=off. */
  logFps: true,

  /* Chu kỳ in FPS (mili giây). */
  fpsInterval: 1000,

  /* FPS mục tiêu; thấp hơn ~90% giá trị này thì console.warn. */
  fpsTarget: 60
};


/* =========================================
   05. SUBMODEL_MATERIAL — MATERIAL DÙNG CHUNG
   Mọi sub-model dùng một MeshStandardMaterial + texture ở
   ASSETS.textures (UV nằm sẵn trong GLB). Logo chính không
   bị ảnh hưởng.
   Sub-model xoay vòng ba chế độ (MODES, mục 10):
     default   material này, KHÔNG Emissive
     metallic  kim loại
     emissive  material này + Emissive lấy màu từ base color
========================================= */

export const SUBMODEL_MATERIAL = {

  /* false = luôn dùng material trong GLB. */
  enabled: true,

  /* Cách dùng kênh Alpha của base color:
       "cutout"  cắt theo ngưỡng (rẻ nhất, bóng đúng hình)
       "blend"   trong suốt mềm (tốn hơn, có thể sai thứ tự vẽ)
       "opaque"  bỏ qua alpha */
  alphaMode: "cutout",

  /* Ngưỡng cắt khi alphaMode = "cutout" (0–1). */
  alphaCutoff: 0.5,

  /* Hệ số nhân lên kênh G (roughness) và B (metallic) của ORM. */
  roughness: 1,
  metalness: 1,

  /* Độ mạnh AO, kênh R của ORM (0–1). */
  aoIntensity: 1,

  /* Lọc bất đẳng hướng (texture nét khi nhìn nghiêng); bị giới
     hạn bởi GPU. FPS: 1–8, 4 là cân bằng. */
  anisotropy: 4,

  /* Mặt hiển thị: "auto" (theo GLB) · "front" · "double". */
  side: "auto",

  /* Dùng khi thiếu texture ORM (0–1). */
  fallbackRoughness: 0.5,
  fallbackMetalness: 0
};


/* =========================================
   06. LOOK — HÌNH ẢNH VÀ ÁNH SÁNG
========================================= */

export const LOOK = {

  /* Exposure của rig dự phòng (tone mapping AgX). Khi đèn JSON
     tải được, exposure lấy từ JSON và giá trị này bị bỏ qua. */
  exposure: 1.0,

  /* true = dùng hero_lighting.json; false = luôn dùng rig JS. */
  useImportedLighting: true,

  /* Hệ số nhân DUY NHẤT cho độ sáng đèn (cả JSON và rig JS),
     áp dụng sau khi quy đổi đơn vị từ Blender.
     DevTools: PHATARIAN.setLightingScale(v) */
  lightingScale: 1,

  /* Bù cường độ đèn Point/Spot theo tỷ lệ model (luật bình
     phương nghịch đảo). Chỉ tắt khi hiệu chuẩn thủ công. */
  compensateModelScale: true,

  /* Rig JS dự phòng, chỉ chạy khi không có đèn JSON:
     đèn chính / đèn phụ / đèn viền. */
  keyIntensity: 2.1,
  fillIntensity: 0.12,
  rimIntensity: 0.65,

  /* true = sub-model đổi ngẫu nhiên giữa ba chế độ material.
     false = đứng yên ở "default" (không Emissive). */
  cycleSatelliteMaterials: true,

  /* Hiện sub-model. false = không tải luôn. Phím S bật/tắt. */
  showSatellites: true,

  /* Logo tự xoay + nổi. false = đứng yên. Phím Space tạm dừng. */
  autoRotate: true,

  /* Tốc độ tự xoay (radian/giây). */
  rotationSpeed: 0.135,

  /* Bật công cụ lookdev; không cần sửa, thêm ?lookdev vào URL. */
  debug: /[?&]lookdev\b/.test(location.search)
};


/* =========================================
   07. BLOOM — QUẦNG SÁNG EMISSIVE
   Chỉ phần Emissive phát quầng; highlight và HDRI thì không.
========================================= */

export const BLOOM = {

  /* "auto" (bật khi có Emissive) · "on" · "off".
     FPS: "off" nhẹ GPU nhất. */
  mode: "auto",

  /* Cường độ quầng sáng. */
  strength: 0.7,

  /* Độ lan (0–1). */
  radius: 0.45,

  /* Ngưỡng độ chói trên kênh Emissive; 0 = mọi vùng Emissive. */
  threshold: 0.0,

  /* Hệ số nhân strength trên mobile / cảm ứng. */
  mobileStrength: 0.8
};


/* =========================================
   08. INERTIA — QUÁN TÍNH KHI KÉO LOGO
   Góc hiển thị đuổi theo tay bằng lò xo; thả tay thì còn đà.
   Tự tắt khi người dùng bật "giảm chuyển động".
========================================= */

export const INERTIA = {

  /* false = bám sát tay, không quán tính. */
  enabled: true,

  /* Độ cứng lò xo. Nhỏ = cảm giác nặng, trễ hơn. */
  stiffness: 26,

  /* Giảm chấn. 1 = không vượt quá đích; < 1 = hơi vượt. */
  damping: 0.72,

  /* Ma sát của đà quay (1/s). Lớn = dừng nhanh. */
  friction: 1.5,

  /* Phần vận tốc lúc thả được giữ làm đà (0–1). */
  releaseGain: 0.85,

  /* Trần tốc độ đà quay (radian/giây). */
  maxSpin: 6,

  /* Giữ yên tay lâu hơn mức này (ms) rồi thả → không có đà. */
  holdMs: 90,

  /* Ngưỡng coi là đã dừng (radian, radian/giây). */
  restAngle: 0.0004,
  restSpeed: 0.002
};


/* =========================================
   09. SHADOW — BÓNG ĐỔ
   Chỉ một đèn đổ bóng; bóng tính từ logo chính.
========================================= */

export const SHADOW = {

  /* false = tắt bóng. FPS: tắt nhẹ hơn rõ rệt trên máy yếu. */
  enabled: true,

  /* Độ phân giải shadow map desktop / mobile.
     FPS: 2048 nét hơn nhưng gấp 4 lần pixel so với 1024. */
  mapSize: 1024,
  mobileMapSize: 512,

  /* Độ mềm viền bóng (PCF). */
  radius: 2.5,

  /* Chống sọc bóng (shadow acne). Sọc → chỉnh nhẹ; bóng tách
     khỏi vật → giảm độ lớn. */
  bias: -0.0005,
  normalBias: 0.02,

  /* Khoảng dư quanh logo trong vùng tính bóng. */
  padding: 0.12,

  /* Chừa chỗ cho chuyển động nổi lên xuống. */
  floatMargin: 0.055,

  /* Khoảng cách camera bóng tới tâm logo. */
  lightDistance: 10,

  /* Sub-model đổ / nhận bóng. FPS: để false là nhẹ nhất. */
  satelliteCastShadow: false,
  satelliteReceiveShadow: false
};


/* =========================================
   10. CAMERA, LOGO, ORBIT, MODES
========================================= */

export const CAMERA = {
  fov: 39,          /* góc nhìn dọc (độ) */
  near: 0.1,        /* mặt cắt gần */
  far: 80,          /* mặt cắt xa */
  distance: 11.45   /* khoảng cách tới tâm; lớn = vật nhỏ hơn */
};

export const LOGO = {
  size: 3.08,         /* cạnh lớn nhất sau chuẩn hoá (đơn vị scene) */
  y: 0.13,            /* vị trí theo chiều dọc */
  floatAmount: 0.045, /* biên độ nổi lên xuống */
  floatSpeed: 0.68    /* tốc độ nổi */
};

export const ORBIT = {
  height: 1.79,     /* bán kính quỹ đạo theo chiều dọc */
  rearDepth: 7.6,   /* độ sâu phía sau logo */
  frontDepth: 1.85, /* độ sâu phía trước logo */
  speed: 0.112      /* tốc độ góc (radian/giây) */
};

/* Các chế độ material sub-model xoay vòng. Phần tử hợp lệ:
   "default", "metallic", "emissive". Giữ ít nhất hai. */
export const MODES = ["default", "metallic", "emissive"];


/* =========================================
   11. TIỆN ÍCH (không cần chỉnh)
========================================= */

/* Số hữu hạn > 0, không thì trả fallback. */
export const positive = (value, fallback = 1) =>
  Number.isFinite(value) && value > 0 ? value : fallback;

/* Số hữu hạn ≥ 0, không thì trả fallback. */
export const nonNegative = (value, fallback = 1) =>
  Number.isFinite(value) && value >= 0 ? value : fallback;

export const TAU = Math.PI * 2;

export const random = (a, b) => a + Math.random() * (b - a);

export const clamp = THREE.MathUtils.clamp;
