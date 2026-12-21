/* =========================================
   PHATARIAN — hero/config.js
   Hằng số cấu hình của Hero (WebGPU):
   assets, LOOK, SHADOW, CAMERA, LOGO, ORBIT.

   Đây là khu vực chính để chỉnh chất lượng
   hình ảnh và ánh sáng.
========================================= */

import * as THREE from "three/webgpu";


/* =========================================
   01. GITHUB ASSETS
========================================= */

export const REPO = "phatarian/welcome";

export const BRANCH = "main";

export const SUB_FOLDER = "asset/models/logo";

export const encodePath = path =>
  path
    .split("/")
    .map(encodeURIComponent)
    .join("/");

export const rawURL = path =>
  `https://raw.githubusercontent.com/` +
  `${REPO}/` +
  `${encodeURIComponent(BRANCH)}/` +
  `${encodePath(path)}`;

export const ASSETS = {

  logo: rawURL(
    "asset/models/LogoModel.glb"
  ),

  /*
    Lighting JSON (xuất từ Blender bằng
    scripts/blender/export_lighting.py).

    Thứ tự thử: file cục bộ cùng origin trước
    (tiện cho test local / GitHub Pages),
    sau đó bản trên GitHub raw.
    Cả hai đều lỗi → JS fallback rig.
  */

  lighting: [

    new URL(
      "asset/lighting/hero_lighting.json",
      document.baseURI
    ).href,

    rawURL(
      "asset/lighting/hero_lighting.json"
    )

  ],

  hdr: rawURL(
    "asset/hdri/studio_wizja_02_2k.hdr"
  )

};


/* =========================================
   02. RENDER LOOK DEVELOPMENT

   Đây là khu vực chính để chỉnh
   chất lượng hình ảnh và ánh sáng.
========================================= */

export const LOOK = {

  /*
    Color management của rig JS dự phòng:
    AgX, Look None.

    Exposure 1.0 tương đương Exposure 0
    trong Blender (Exposure_three = 2^Exposure_blender).

    Khi hero_lighting.json hợp lệ, ColorManagement.js
    là nơi DUY NHẤT ghi renderer.toneMapping và
    renderer.toneMappingExposure (lấy từ khối
    "colorManagement" của JSON) — giá trị này chỉ
    còn dùng cho chế độ fallback, tránh áp dụng
    Exposure hai lần.
  */

  exposure: 1.0,

  /*
    Cường độ HDRI.
    HDRI chỉ đóng vai trò ánh sáng
    môi trường và phản chiếu.
  */

  environmentIntensity: 0.4,

  /*
    Xoay HDRI theo trục Y, đơn vị độ.
    Dùng để kiểm soát hướng phản chiếu.
  */

  environmentRotationY: 0,

  /*
    Sử dụng lighting rig từ
    asset/lighting/hero_lighting.json.
    false = luôn dùng rig JS dự phòng.
  */

  useImportedLighting: true,

  /*
    Hệ số tổng DUY NHẤT cho độ sáng đèn.

    Áp dụng SAU khi đã quy đổi đơn vị vật lý
    (LightConverter.js), không thay thế công thức
    quy đổi. 1 = đúng giá trị quy đổi từ Blender.
    Áp dụng cho cả rig JSON và rig JS dự phòng.
  */

  lightingScale: 1,

  /*
    Đèn Point/Spot tuân theo định luật bình phương
    nghịch đảo, nên khi logo được chuẩn hóa về
    LOGO.size (scale s) cường độ candela phải nhân s²
    để độ rọi trên logo giống hệt trong Blender.
    Sun và Area (độ chói) không phụ thuộc khoảng cách.
    Chỉ tắt khi đang hiệu chuẩn thủ công.
  */

  compensateModelScale: true,

  /*
    Rig JS dự phòng (key / fill / rim).
    Chỉ hoạt động khi hero_lighting.json
    không tải được hoặc không có đèn hợp lệ.
    Đây là giá trị art-direct của rig dự phòng,
    không phải hệ số giảm sáng cho đèn Blender.
  */

  keyIntensity: 2.1,

  fillIntensity: 0.12,

  rimIntensity: 0.65,

  /*
    Không sử dụng AmbientLight hoặc
    HemisphereLight để tránh phẳng khối.
  */

  ambientIntensity: 0,

  hemisphereIntensity: 0,

  /*
    Giữ nguyên material từ Blender.
  */

  preserveOriginalMaterials: true,

  /*
    Chỉ có tác dụng khi
    preserveOriginalMaterials = false.
  */

  overrideMetalness: 0.95,

  overrideRoughness: 0.26,

  /*
    Không áp dụng material cycling
    cho logo chính.
  */

  cycleSatelliteMaterials: true,

  showSatellites: true,

  /*
    Vô hiệu hóa chuyển động tự động
    nếu muốn dùng như một ảnh render tĩnh.
  */

  autoRotate: true,

  rotationSpeed: 0.135,

  /*
    Bật để xem thông số ở DevTools và tạo
    window.PHATARIAN (LookDev controls).

    Có thể bật nhanh bằng cách thêm ?lookdev vào URL.
  */

  debug: /[?&]lookdev\b/.test(location.search)

};


/* =========================================
   02b. BLOOM (EMISSIVE)

   Bloom CHỌN LỌC: chỉ vật liệu có Emissive phát
   sáng. Bloom đọc kênh emissive (MRT) của scene
   pass, nên vùng sáng do ánh sáng phản chiếu / HDRI
   KHÔNG bị bloom.

   Tone mapping + exposure vẫn do ColorManagement.js
   quyết định (PostProcessing áp dụng ở bước cuối).
========================================= */

export const BLOOM = {

  /*
    "auto" — chỉ bật khi scene thực sự có vật liệu
             emissive (không tốn GPU khi không cần)
    "on"   — luôn bật
    "off"  — tắt hẳn (render trực tiếp như trước)
  */

  mode: "auto",

  /* Cường độ quầng sáng. */

  strength: 0.7,

  /* Độ lan của quầng sáng (0–1). */

  radius: 0.45,

  /* Ngưỡng độ chói trên kênh emissive. */

  threshold: 0.0,

  /*
    Màn hình hẹp / cảm ứng: nhân hệ số này vào
    strength (bloom rẻ hơn khi nhìn nhỏ).
  */

  mobileStrength: 0.8

};


/* =========================================
   02c. INERTIA — QUÁN TÍNH KHI XOAY LOGO

   Hai thành phần:

   1. SPRING (độ "nặng" khi kéo)
      Góc hiển thị đuổi theo góc mục tiêu bằng lò xo
      có giảm chấn thay vì nội suy nhanh như trước:
      logo chậm tăng tốc, chậm dừng, hơi vượt nhẹ.

   2. MOMENTUM (đà quay sau khi thả)
      Vận tốc kéo lúc thả được giữ lại và tắt dần theo
      ma sát: vuốt nhanh → logo tiếp tục quay rồi
      dừng từ từ. Chạm vào logo để chặn đà.

   prefers-reduced-motion: tắt quán tính, quay đúng
   theo tay như phiên bản cũ.
========================================= */

export const INERTIA = {

  enabled: true,

  /*
    Độ cứng lò xo (ω², rad²/s²).
    Nhỏ = nặng, chậm đuổi theo. Phiên bản cũ ≈ 15 (nội
    suy mũ) tương đương phản hồi ~0.07 s; 26 ≈ 0.2 s.
  */

  stiffness: 26,

  /*
    Hệ số giảm chấn ζ.
    1 = tới đích nhanh nhất không vượt; < 1 hơi vượt
    (cảm giác vật nặng); 0.72 → vượt ≈ 3%.
  */

  damping: 0.72,

  /*
    Ma sát của đà quay (1/s):
    v ← v · e^(−friction·dt). 1.5 → nửa vận tốc sau ≈ 0.46 s.
  */

  friction: 1.5,

  /* Phần vận tốc lúc thả được giữ lại làm đà quay. */

  releaseGain: 0.85,

  /* Giới hạn đà quay (rad/s) để vuốt mạnh không quay mất kiểm soát. */

  maxSpin: 6,

  /*
    Thả tay sau khi đã dừng quá lâu (ms) thì không có đà
    (người dùng chủ động giữ yên).
  */

  holdMs: 90,

  /* Dưới ngưỡng này coi là đã dừng (rad, rad/s). */

  restAngle: 0.0004,

  restSpeed: 0.002

};


/* =========================================
   03. SHADOW QUALITY
========================================= */

export const SHADOW = {

  enabled: true,

  /*
    2048: cân bằng chất lượng và hiệu suất.
    4096: dùng để kiểm tra desktop.
  */

  mapSize: 2048,

  /*
    Màn hình hẹp / cảm ứng: giảm shadow map
    để ưu tiên hiệu năng mobile.
  */

  mobileMapSize: 1024,

  /*
    Chế độ PCFSoft có kernel riêng.
    Radius chủ yếu hữu ích khi dùng PCF.
  */

  radius: 1.25,

  bias: -0.0005,

  normalBias: 0.02,

  /*
    Khoảng dư quanh logo.
  */

  padding: 0.12,

  /*
    Biên độ chuyển động theo chiều dọc.
  */

  floatMargin: 0.055,

  /*
    Khoảng cách camera shadow
    tới tâm của logo.
  */

  lightDistance: 10,

  /*
    Vô hiệu hóa bóng ngoài ý muốn
    từ các vệ tinh lên logo chính.
  */

  satelliteCastShadow: false,

  satelliteReceiveShadow: false

};


/* =========================================
   04. CAMERA AND ORBIT
========================================= */

export const CAMERA = {

  fov: 39,

  near: 0.1,

  far: 80,

  distance: 11.45,

  maxPixelRatio: 2

};

export const LOGO = {

  size: 3.08,

  y: 0.13,

  floatAmount: 0.045,

  floatSpeed: 0.68

};

export const ORBIT = {

  height: 1.79,

  rearDepth: 7.6,

  frontDepth: 1.85,

  speed: 0.112

};

export const MODES = [
  "default",
  "metallic",
  "normal",
  "wireframe"
];

export const TAU = Math.PI * 2;

export const random = (a, b) =>
  a + Math.random() * (b - a);

export const clamp = THREE.MathUtils.clamp;
