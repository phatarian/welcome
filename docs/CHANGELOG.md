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
