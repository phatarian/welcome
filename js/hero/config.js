/* =========================================
   PHATARIAN — hero/config.js
   Hằng số cấu hình của Hero (WebGPU):
   assets, HERO, FONT, PERF, SUBMODEL_MATERIAL, LOOK, SHADOW, CAMERA, LOGO, ORBIT.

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

  /*
    HDRI môi trường (EXR) — tải bằng EXRLoader.
    Thứ tự thử: cục bộ cùng origin, rồi GitHub raw.
  */

  hdri: [

    new URL(
      "asset/hdri/hero_hdri.exr",
      document.baseURI
    ).href,

    rawURL(
      "asset/hdri/hero_hdri.exr"
    )

  ],

  /*
    HDRI của phiên bản cũ. CHỈ được thử khi cả hero_hdri.exr
    và hero_lighting.json đều lỗi, để chế độ dự phòng giống
    phiên bản trước (rig JS + studio HDR).
  */

  hdriLegacy: rawURL(
    "asset/hdri/studio_wizja_02_2k.hdr"
  ),

  /*
    UNIVERSAL TEXTURE của toàn bộ sub-model (asset/textures/).
    Mỗi texture thử: cục bộ cùng origin → GitHub raw.

      baseColor   RGB: Base Color · A: Alpha
      orm         R: AO · G: Roughness · B: Metallic
      emissive    RGB: Emissive
  */

  textures: {

    baseColor: [

      new URL(
        "asset/textures/software_logo_master_BC.webp",
        document.baseURI
      ).href,

      rawURL(
        "asset/textures/software_logo_master_BC.webp"
      )

    ],

    orm: [

      new URL(
        "asset/textures/software_logo_master_ORM.webp",
        document.baseURI
      ).href,

      rawURL(
        "asset/textures/software_logo_master_ORM.webp"
      )

    ],

    emissive: [

      new URL(
        "asset/textures/software_logo_master_E.webp",
        document.baseURI
      ).href,

      rawURL(
        "asset/textures/software_logo_master_E.webp"
      )

    ]
  }

};


/* =========================================
   02a. HERO — THAM SỐ 3D TẬP TRUNG

   Chỉnh nhanh mô hình Hero, vệ tinh và HDRI tại MỘT chỗ.
   Giá trị mặc định giữ nguyên diện mạo của phiên bản trước
   (các hệ số nhân = 1).

   Thêm ?lookdev vào URL để có window.PHATARIAN.HERO và
   chỉnh trực tiếp: heroScale chỉ có hiệu lực lúc nạp model
   (cần tải lại trang), các tham số còn lại đổi tức thì.
========================================= */

export const HERO = {

  /*
    heroScale — tỷ lệ kích thước mô hình chính (LogoModel.glb).
    Nhân vào LOGO.size (3.08) lúc chuẩn hóa model: 1 = như cũ,
    1.2 = lớn hơn 20%.

    Đèn từ hero_lighting.json đi theo model (vị trí + bù độ rọi
    theo scale), nên độ sáng trên model không đổi khi đổi tỷ lệ.
  */

  heroScale: 1,

  /*
    submodelScale — tỷ lệ kích thước các mô hình phụ (vệ tinh
    trong asset/models/logo/*.glb). Hệ số nhân: 1 = như cũ.
  */

  submodelScale: 1,

  /*
    submodelEmissiveIntensity — độ sáng Emissive của sub-model
    (hệ số nhân lên texture software_logo_master_E.webp).
    1 = như texture, 0 = tắt phát sáng, 2 = sáng gấp đôi.

    Cường độ này cũng quyết định độ chói của bloom quanh sub-model
    (bloom đọc kênh emissive). Đổi tức thì khi chỉnh bằng
    window.PHATARIAN.setSubmodelEmissive(v) (?lookdev).
  */

  submodelEmissiveIntensity: 1,

  /*
    orbitDiameter — đường kính quỹ đạo xoay của submodel.
    Hệ số nhân áp đều lên cả ba bán kính của quỹ đạo (ngang,
    đứng, chiều sâu): 1 = như cũ, 1.3 = quỹ đạo rộng hơn 30%,
    0.8 = thu hẹp 20%.
  */

  orbitDiameter: 1.2,

  /*
    submodelSpeed — tốc độ di chuyển (quay quanh quỹ đạo) và tự
    xoay của submodel. Hệ số nhân lên ORBIT.speed và tốc độ tự
    xoay: 1 = như cũ, 0 = đứng yên, 2 = nhanh gấp đôi.
  */

  submodelSpeed: 1.2,

  /*
    hdriIntensity — cường độ sáng của môi trường HDRI
    (scene.environmentIntensity, tức envMapIntensity toàn
    scene). HDRI chỉ đóng vai trò ánh sáng môi trường và phản
    chiếu, không hiển thị làm nền.
  */

  hdriIntensity: 0.4,

  /*
    hdriRotation — góc xoay HDRI quanh trục Y, đơn vị độ
    (scene.environmentRotation.y). Dùng để chỉnh hướng phản chiếu.
  */

  hdriRotation: 0

};

/* Số hữu hạn > 0 (tỷ lệ), nếu không thì dùng giá trị mặc định. */

export const positive = (value, fallback = 1) =>
  Number.isFinite(value) && value > 0 ? value : fallback;

/* Số hữu hạn ≥ 0 (tốc độ, cho phép 0 = đứng yên). */

export const nonNegative = (value, fallback = 1) =>
  Number.isFinite(value) && value >= 0 ? value : fallback;


/* =========================================
   02-font. FONT SIZE CỦA HERO

   Cỡ chữ của khối chữ trong Hero. Mặc định = đúng giá
   trị CSS cũ (không đổi diện mạo); chỉ cần sửa số ở đây.

   Giá trị:
     số      → px           (vd. 96)
     chuỗi   → CSS length   (vd. "clamp(36px, 8vw, 100px)", "6vw")
     null    → dùng giá trị CSS mặc định

   Màn hình hẹp (≤ 650px) dùng nhóm *Mobile.
   scale nhân đều lên TẤT CẢ cỡ chữ Hero (1 = giữ nguyên).

   Áp dụng bằng CSS custom properties (--hero-*) khi Hero khởi
   động; JS lỗi thì CSS vẫn hiển thị đúng cỡ mặc định.
========================================= */

export const FONT = {

  scale: 1,

  /* Chữ chính PHATARIAN (h1). */

  titleSize: "clamp(36px, 8vw, 100px)",

  titleSizeMobile: "clamp(27px, 9.5vw, 65px)",

  /* Dòng trên tiêu đề ("3D Artist"). */

  eyebrowSize: 10,

  eyebrowSizeMobile: 10,

  /* Dòng dưới tiêu đề ("Vehicle · Hard Surface · Tools"). */

  subtitleSize: 10,

  subtitleSizeMobile: 9

};


/* =========================================
   02-perf. HIỆU NĂNG + FPS

   Giá trị mặc định ưu tiên FPS ỔN ĐỊNH: chi phí GPU của Hero
   chủ yếu tỉ lệ với số pixel render, nên đây là núm vặn
   hiệu quả nhất.

   • DPR 2 → 1.5 : còn ~56% số pixel (retina 2× giảm ~44% tải
     fragment + bloom) mà logo vẫn nét. Mobile: 1.25.
   • Shadow map (mục 03): 2048 → 1024 (mobile 512).
   • Anisotropy / MSAA giữ ở mức vừa đủ.

   Cần nét hơn (màn hình lớn, GPU mạnh) → tăng
   maxPixelRatio lên 2, SHADOW.mapSize lên 2048.
========================================= */

export const PERF = {

  /* Giới hạn pixel ratio khi render (nhân với devicePixelRatio). */

  maxPixelRatio: 1.5,

  /* Màn hình hẹp / cảm ứng. */

  mobileMaxPixelRatio: 1.25,

  /* MSAA của WebGPURenderer. Với DPR ≤ 1.5 vẫn nên bật. */

  antialias: true,

  /* In FPS ra console. Tắt nhanh bằng ?fps=off, bật bằng ?fps=on. */

  logFps: true,

  /* Chu kỳ báo cáo (ms). */

  fpsInterval: 1000,

  /* FPS mục tiêu: thấp hơn ~90% mục tiêu → báo bằng console.warn. */

  fpsTarget: 60

};


/* =========================================
   02-submodel. UNIVERSAL TEXTURE CHO SUB-MODEL

   Mọi sub-model (asset/models/logo/*.glb) dùng CHUNG một
   MeshStandardMaterial + ba texture trong asset/textures/
   (xem ASSETS.textures). UV đã chuẩn bị sẵn trong GLB.
   Hero Model KHÔNG bị ảnh hưởng.

   Material gốc của GLB bị thay (và giải phóng cùng texture
   của chúng) → ít material, ít texture memory, ít đổi trạng
   thái GPU. Geometry, UV, hierarchy, transform giữ nguyên.
========================================= */

export const SUBMODEL_MATERIAL = {

  /* false → giữ nguyên material gốc trong GLB như trước. */

  enabled: true,

  /*
    Cách dùng kênh Alpha của Base Color:
      "cutout"  alpha test (mặc định, rẻ nhất: không phải sắp
                xếp trong, bóng đổ đúng hình)
      "blend"   trong suốt mềm (đắt hơn, có thể sai thứ tự)
      "opaque"  bỏ qua alpha
  */

  alphaMode: "cutout",

  /* Ngưỡng alpha test khi alphaMode = "cutout". */

  alphaCutoff: 0.5,

  /*
    Hệ số nhân lên kênh G (Roughness) và B (Metallic) của ORM:
    1 = dùng đúng giá trị đã vẽ trong texture.
  */

  roughness: 1,

  metalness: 1,

  /* Độ mạnh AO (kênh R của ORM). */

  aoIntensity: 1,

  /* Độ sáng Emissive: HERO.submodelEmissiveIntensity (mục 02a). */

  /* Anisotropic filtering (bị giới hạn bởi GPU). 4 = cân bằng. */

  anisotropy: 4,

  /*
    Mặt hiển thị:
      "auto"    theo từng GLB gốc (thường chỉ 1 material; thêm 1 nếu
                GLB trộn lẫn một mặt / hai mặt)
      "front" / "double"  ép một giá trị
  */

  side: "auto",

  /* Giá trị khi THIẾU texture ORM. */

  fallbackRoughness: 0.5,

  fallbackMetalness: 0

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
    Cường độ + góc xoay HDRI nằm ở HERO.hdriIntensity /
    HERO.hdriRotation (mục 02a bên dưới).
  */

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

  radius: 0.2,

  /* Ngưỡng độ chói trên kênh emissive. */

  threshold: 0.0,

  /*
    Màn hình hẹp / cảm ứng: nhân hệ số này vào
    strength (bloom rẻ hơn khi nhìn nhỏ).
  */

  mobileStrength: 0.6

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
    1024: mặc định ưu tiên FPS ổn định (bóng chỉ đổ từ logo
    chính, frustum bó sát logo nên 1024 vẫn đủ nét với PCFSoft).
    Thấy răng cưa trong bóng → tăng lên 2048.
    4096: chỉ dùng để kiểm tra desktop.
  */

  mapSize: 1024,

  /*
    Màn hình hẹp / cảm ứng: shadow map nhỏ hơn
    để ưu tiên hiệu năng mobile.
  */

  mobileMapSize: 512,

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

  distance: 11.45

  /* Pixel ratio: xem PERF.maxPixelRatio / PERF.mobileMaxPixelRatio. */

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
