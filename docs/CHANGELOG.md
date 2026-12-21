# Change Log so với source gốc (D07)

Nguồn gốc: `welcome-main.zip` (index.html ~5.500 dòng, CSS + 4 script inline, `js/main.js` rỗng).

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
* Logo Header là `<video src="asset/images/logo.webm" autoplay loop muted playsinline>` (nền trong suốt).
  Không phát được → tự thay bằng chữ "P" như cũ; `prefers-reduced-motion` → dừng ở khung đầu.
* Favicon: `js/features/brand.js` vẽ khung hình đầu có hình của `logo.webm` (video ẩn riêng, không tua logo
  đang hiển thị) lên `<canvas>` → PNG (giữ alpha) → `<link id="siteIcon">`. Lỗi → giữ favicon SVG "P".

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
