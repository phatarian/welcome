# Change Log so với source gốc (D07)

Nguồn gốc: `welcome-main.zip` (index.html ~5.500 dòng, CSS + 4 script inline, `js/main.js` rỗng).

## 2026-12-23

- Sub-model: nạp một file `asset/models/logo/software_logo.glb`; mỗi object cấp cao nhất là một sub-model, số lượng tự nhận. Không còn gọi GitHub API.

## 2026-12-22

- Hero: bóng đổ chuyển sang `PCFShadowMap`, `SHADOW.radius` = 2.5.
- Sub-model: Emissive dùng chung `software_logo_master_BC.webp`; không còn cần `_E.webp`.
- Bỏ thư mục `tests/` khỏi gói giao.

## Cấu trúc
* `index.html` chỉ còn markup. CSS → `css/` (4 file, giữ đúng thứ tự cascade). JS → `js/` (ES module).
* Ba script inline (sao nền, carousel dự án, form liên hệ) → `js/features/*.js`, **nội dung giữ nguyên**
  (bọc trong hàm `initXxx()`).
* Script Hero (~3.100 dòng) → `js/hero/{config,hero,model-utils}.js`; phần ánh sáng/bóng → `js/lighting/*`.
* `js/main.js` (trước đây rỗng) trở thành điểm vào. Hero được `import()` động: nếu CDN Three.js lỗi,
  phần còn lại của trang vẫn chạy, và `heroFallback` tĩnh được hiện như trước.
* Markup: thêm `<main class="story" id="story">` + `<div class="stage" id="stage">` bọc các Section.
  Không đổi id/class/nội dung nào. Thêm GSAP 3.13.0 + ScrollTrigger từ jsDelivr (ghim phiên bản).

## System A — Transition Engine (mới)
Xem `docs/TRANSITION_ENGINE.md`. Vá nhỏ ở `project-carousel.js`: `measure()` bỏ qua khi width = 0
(Section ẩn trong Stage) để không mất vị trí cuộn của carousel.

## System B — Lighting Pipeline (mới)
* **Thay** đường nhập đèn từ `hero_lighting.glb` (KHR_lights_punctual) bằng `hero_lighting.json`. File GLB
  không còn được tham chiếu (vẫn nằm trong repo). Đường dẫn: `asset/lighting/` (repo dùng `asset/`, không phải `assets/`).
* Exporter `scripts/blender/export_lighting.py`; quy đổi đơn vị theo từng loại đèn; nón Spot giải chính xác;
  Area → `RectAreaLight` qua `RectAreaLightNode.setLTC` (đường WebGPU) có phương án `SpotLight` xấp xỉ.
* Rig JS cũ (key/fill/rim, thông số art-direct **giữ nguyên**) → `LightingFallback.js`; chỉ tắt sau khi rig JSON xong.
* `LOOK.lightingScale` là hệ số tổng duy nhất. Thêm `LOOK.compensateModelScale` (bù `s²` cho Point/Spot).
  Rig cũ chỉ bù theo scale responsive `k²`, không bù scale chuẩn hóa model → độ rọi trên logo lệch so với Blender
  khi `fit.scale ≠ 1`; nay bù theo tổng scale.
* Tone mapping/exposure do `ColorManagement.js` ghi **duy nhất** (`Exposure = 2^stops`). Bỏ kẹp exposure `[0.1, 2.0]`
  trước đây (giới hạn tùy tiện); chỉ còn chặn ±10 stop để tránh NaN.
* Shadow: chọn 1 đèn theo độ rọi hiệu dụng; shadow map 1024 trên mobile (`SHADOW.mobileMapSize`).
* Về "hệ số giảm sáng tùy tiện (×0.6, ×0.1, ×0.08, max 2.1)" trong brief: **bản code này không còn các hệ số đó**
  trên đường đèn nhập (đã là 1:1). Các giá trị còn lại (`keyIntensity 2.1`, `fill 0.12`, `rim 0.65`) là art-direct của
  rig dự phòng nên được giữ.

## Tính năng bổ sung theo yêu cầu thêm
* **Bloom cho vật liệu Emissive** (`js/hero/bloom.js`, cấu hình `BLOOM`): bloom chọn lọc qua kênh emissive (MRT),
  tự bật khi scene có vật liệu emissive (`mode: "auto"`), không tốn GPU khi không có. Scene pass dùng camera riêng
  (xem ghi chú trong file: nếu dùng chung camera, Three.js r178 làm model biến mất khi chuyển từ render trực tiếp sang MRT).
  Mọi lỗi pipeline → tự tắt bloom và render trực tiếp.
* **Quán tính khi xoay logo** (`js/hero/inertia.js`, cấu hình `INERTIA`): lò xo giảm chấn (nặng, hơi vượt) +
  đà quay sau khi thả (ma sát, giới hạn `maxSpin`), chạm để chặn đà; tích phân đà chính xác nên độc lập tốc độ khung hình.
  `prefers-reduced-motion` tắt quán tính (quay đúng theo tay như trước). Đo trên bước đáp ứng: tới 63% mất 0,34 s (trước: 0,07 s), vượt đích 3,6 %, ổn định ±2 % sau 1,15 s; vuốt tối đa 6 rad/s lướt thêm ≈ 195° với nửa vận tốc sau 0,46 s.
* `?lookdev` bật `window.PHATARIAN` (trước đây phải sửa `LOOK.debug`).

## Không đổi
HTML/CSS của mọi Section, Header, Footer, Hero (nội dung + layout), Carousel, Form, tương tác logo bằng
chuột/cảm ứng/bàn phím (ngoài quán tính), vệ tinh, HDRI, vật liệu, vòng lặp render theo nhu cầu.

---

# Bản cập nhật Dec 2026 (welcome-main-updated)

## 1. Cuộn từng Section (UI/UX)
* **Desktop**: một lần cuộn (wheel) = đúng một Section liền kề, chuyển mượt; sự kiện thừa của cùng đợt
  cuộn (con lăn xoay nhanh, quán tính touchpad) bị bỏ qua. Nội dung cuộn được bên trong Section, cuộn
  ngang, hộp thoại và footer vẫn cuộn tự nhiên. → `ScrollController.js`, `paging.js`.
* **Mobile**: vị trí cuộn bị kẹp trong ±1 Section quanh nơi chạm (kể cả quán tính) → không vọt qua nhiều
  Section khi vuốt mạnh. Cuộn nội dung bên trong Section giữ nguyên.
* **Header**: bấm Section ở xa chạy MỘT tween liên tục tới đích. Nguyên nhân khựng cũ: mỗi cặp Section
  trong timeline có `power2.inOut` riêng nên chuyển động về 0 ở mọi ranh giới. Nay timeline từng cặp tuyến
  tính (`TRANSITION.pairEase = "none"`), easing nằm ở tween cuộn / snap; snap không chen vào khi tween chạy.
* Snap trở thành hàm (directional, tôn trọng giới hạn cảm ứng) làm lưới an toàn cho thanh cuộn / bàn phím.

## 2. Nội dung
* "Tools & Add-ons" → **Initiatives Lab** (tiêu đề Section + menu Header). `id="tools"` giữ nguyên để link
  `#tools` cũ vẫn hoạt động.

## 3. Logo + Favicon
* ~~`logo.webm`~~ → **`asset/images/logo.webp`** (xem mục "Đợt 3" bên dưới).
* Favicon: xem "Đợt 3" bên dưới.

## 4. Typography
* `@font-face` cục bộ trong `css/base.css`: `hero.ttf` (h1 PHATARIAN + wordmark Header), `title.ttf` (h2, h3),
  `text.ttf` (toàn bộ nội dung còn lại). `font-weight: 100 900` để không bị giả lập chữ đậm. Có `<link rel="preload">`.

## 5. Ánh sáng Hero: HDRI EXR + JSON
* `EXRLoader` nạp `asset/hdri/hero_hdri.exr` (cùng origin → GitHub raw). Bốn chế độ COMBINED / HDRI ONLY /
  JSON ONLY / FALLBACK, log trạng thái từng file + chế độ đang chạy (luôn in). → `HDRILoader.js`,
  `LightingMode.js`, `hero.js`. Chi tiết trong `LIGHTING_PIPELINE.md`.
* Chế độ FALLBACK thử thêm `studio_wizja_02_2k.hdr` để giống phiên bản cũ.

## 6. Config
* `HERO` trong `js/hero/config.js`: `heroScale`, `submodelScale`, `orbitDiameter`, `submodelSpeed`,
  `hdriIntensity`, `hdriRotation` (mặc định giữ nguyên diện mạo cũ). `LOOK.environmentIntensity` /
  `LOOK.environmentRotationY` được thay bằng `HERO.hdriIntensity` / `HERO.hdriRotation` (một nơi chỉnh duy nhất).
* Vệ tinh dùng đồng hồ riêng `satTime = elapsed × submodelSpeed` (tích phân từng khung hình, đổi tốc độ không
  làm nhảy vị trí).

---

# Bản cập nhật Dec 2026 (đợt 2): Universal Texture · Font size · FPS · Default hiệu năng

## A. Universal Texture cho sub-model
* Mọi sub-model (`asset/models/logo/*.glb`) dùng **chung một `MeshStandardMaterial`** + ba texture trong
  `asset/textures/`: `software_logo_master_BC.webp` (RGB Base Color · A Alpha), `_ORM.webp` (R AO · G Roughness ·
  B Metallic), `_E.webp` (RGB Emissive). ORM là **một** texture gắn vào `aoMap` + `roughnessMap` + `metalnessMap`
  (đúng quy ước glTF) nên chỉ tốn bộ nhớ cho một ảnh. → `js/hero/universal-material.js`, `config.js` (`SUBMODEL_MATERIAL`).
* **Tự gán khi import GLB** (trước `registerModelMeshes`). Chỉ đổi tham chiếu material: geometry, UV, hierarchy,
  transform giữ nguyên. Mesh thiếu UV giữ material gốc. Material + texture gốc của GLB được giải phóng.
* Texture tải **một lần** (song song với việc liệt kê GLB), thử cục bộ → GitHub raw. Color space: BC/E = sRGB,
  ORM = tuyến tính; `flipY = false` (UV glTF). Console in từng texture và tổng kết
  `N meshes in M sub-models → 1 shared material (was K), 3 shared textures; freed …`.
* Alpha của BC: `"cutout"` (mặc định, rẻ nhất, bóng đổ đúng hình) | `"blend"` | `"opaque"`.
* `side: "auto"` theo từng GLB gốc → thường đúng 1 material (thêm 1 nếu GLB trộn mặt đơn / mặt đôi).
* Xoay vòng chế độ material của vệ tinh (`LOOK.cycleSatelliteMaterials`) vẫn hoạt động; biến thể cache theo
  material nguồn nên chỉ có **3 biến thể cho tất cả sub-model**. Riêng chế độ `normal` bị bỏ qua cho material có
  alpha (MeshNormalMaterial không cắt được theo alpha).
* Thiếu `BC` → tắt hẳn, sub-model giữ material gốc như cũ. Thiếu `ORM` → roughness/metalness mặc định
  (`fallbackRoughness/Metalness`). Thiếu `E` → không phát sáng.
* Material có Emissive → `bloom.refresh()` tự bật bloom cho sub-model (BLOOM.mode = "auto").
* Draw calls: số draw call vẫn bằng số mesh (giữ nguyên geometry/hierarchy); phần giảm được là số material,
  texture memory, bind group / đổi pipeline. Giảm thêm draw call cần gộp mesh (BatchedMesh) — chưa làm.

## B. Font size trong config
* `FONT` trong `js/hero/config.js`: `scale`, `titleSize`, `eyebrowSize`, `subtitleSize` (+ nhóm `*Mobile`, ≤ 650px).
  Số = px, chuỗi = CSS (`"clamp(…)"`, `"6vw"`), `null` = mặc định CSS. Mặc định = đúng cỡ CSS cũ.
  Áp dụng bằng biến `--hero-*` (CSS có sẵn mặc định nên JS lỗi vẫn đúng). → `typography.js`.

## C. FPS trong console
* Mỗi `PERF.fpsInterval` (1 s) in: `[Hero] FPS 60.0 · avg 16.7 ms · worst 18.2 ms · 1920×1080px @1.50x`;
  dưới 90% `PERF.fpsTarget` → `console.warn` + `below target`. Khoảng nghỉ dài (tab ẩn, cảnh tĩnh) không tính là
  khung chậm. Tắt/bật nhanh bằng URL `?fps=off` / `?fps=on`. → `fps.js`.

## D. Default tối ưu cho FPS ổn định (`config.js`)
| Tham số | Trước | Nay | Lý do |
|---|---|---|---|
| `PERF.maxPixelRatio` (cũ `CAMERA.maxPixelRatio`) | 2 | **1.5** | còn ~56% số pixel so với DPR 2 |
| `PERF.mobileMaxPixelRatio` | — (2) | **1.25** | mobile / cảm ứng |
| `SHADOW.mapSize` | 2048 | **1024** | frustum bó sát logo, PCFSoft đủ nét |
| `SHADOW.mobileMapSize` | 1024 | **512** | mobile |
| `PERF.antialias` | true (cố định) | true | tách thành tham số |

Các giá trị này **chưa được đo trên phần cứng thật** — dùng log FPS để kiểm chứng; thấy răng cưa hoặc bóng thô thì
tăng `maxPixelRatio` / `SHADOW.mapSize`.

---

# Bản cập nhật Dec 2026 (đợt 3): logo + favicon WebP · Emissive Intensity sub-model

## Logo Header và favicon dùng WebP (thay WebM)
* Header: `<img id="logoImage" src="asset/images/logo.webp">` (WebP động tự phát + lặp, nền trong suốt).
  Không tải được → chữ "P" như bản cũ. `prefers-reduced-motion` → hiển thị khung hình đầu (tĩnh), trả lại ảnh
  động khi tắt chế độ này.
* Favicon: `<link id="siteIcon" type="image/webp" href="asset/images/logo.webp">` — dùng thẳng file WebP, không cần
  script. `logo.webp` lỗi → SVG chữ "P" (`data-fallback`). Tùy chọn `BRAND.staticFavicon = true`
  (`js/features/brand.js`) thay bằng PNG tĩnh của khung hình đầu nếu không muốn icon tab chuyển động.
* Không còn `<video>`, không còn tham chiếu `logo.webm`.

## Emissive Intensity cho sub-model
* `HERO.submodelEmissiveIntensity` (`js/hero/config.js`, mặc định 1): hệ số nhân lên texture
  `software_logo_master_E.webp` cho material dùng chung của mọi sub-model. 0 = tắt phát sáng, >1 = sáng hơn.
  Cũng quyết định độ chói của bloom quanh sub-model.
* Áp dụng tức thì (đồng bộ mỗi khung hình, chỉ làm việc khi giá trị đổi); bloom chỉ được xét lại khi phát sáng
  bật ↔ tắt. Chỉnh trực tiếp bằng `window.PHATARIAN.setSubmodelEmissive(v)` khi có `?lookdev`.
* Thay cho `SUBMODEL_MATERIAL.emissiveIntensity` (đã gỡ để chỉ có một nơi chỉnh).

