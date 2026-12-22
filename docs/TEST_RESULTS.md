# Kết quả kiểm thử (D08 Transition · D09 Lighting · D10 Regression)

Chạy ngày 20/12/2026. Tất cả đạt. Phần **"Chưa kiểm thử được"** ở cuối quan trọng không kém phần đạt.

| Bộ test | Môi trường | Kết quả |
|---|---|---|
| `tests/lighting.test.mjs` + `inertia.test.mjs` + `bloom.test.mjs` | Node 22, three 0.178 | **66/66** |
| `tests/test_exporter.py` | Python 3.12, `bpy` giả lập + shim `mathutils` | đạt (6 đèn xuất, 4 bị loại) |
| `tests/exporter_crosscheck.test.mjs` | Node | **3/3** |
| `tests/browser/run.mjs` A — Transition (desktop) | Chromium 158 headless, 1280×800 | **34/34** |
| B — Lifecycle (resize, reduced-motion, hash, cleanup) | như trên | **12/12** |
| C — Mobile 390×844, touch | như trên | **6/6** |
| D — Lighting + Bloom + Quán tính trong Hero thật | như trên, asset gốc của bạn | **20/20** |

## D08 — Transition (TR01–TR10)

| ID | Đã kiểm tra | Cách |
|---|---|---|
| TR01 3D Depth | `perspective` trên Stage; Z/rotateX/scale thật trong `matrix3d` giữa chuyển cảnh | A |
| TR02 Carousel | Exit: Z<0, scale<1, rotX>0 · Enter: Z<0, rotX<0, lệch xuống | A |
| TR03 Fade | opacity Exit + Enter = 1 ± 0,02 tại p=0,5 | A |
| TR04 Scale | scale đối xứng giữa Exit và Enter (±0,01) | A |
| TR05 Blur | blur hai chiều bằng nhau (±0,05px); `filter:none` khi nghỉ | A |
| TR06 Scroll sync | timeline di chuyển theo cuộn (0<t<1) | A |
| TR07 Snap | dừng 40% → về ranh giới; cuộn qua nhiều Section → ranh giới; không Section treo | A |
| TR08 Reverse | cùng trạng thái tại p=0,5 khi đi ngược; về 0 = identity | A |
| TR09 Mobile | không `overflow:hidden`, không `touch-action:none`; vuốt touch thật chạy + snap; Section cao cuộn bên trong | C |
| TR10 Ổn định | đúng 1 ScrollTrigger + 1 pin-spacer; bật/tắt lặp 3 lần không tích lũy; trạng thái khớp timeline sau resize; không lỗi JS | A, B |

Thêm: chỉ Section active có `pointer-events` và không `inert`; z-index đảo giữa chuyển cảnh; anchor `#work` / logo `#about`;
mở trang với `#tools`; Footer tới được sau Section cuối; `prefers-reduced-motion` và viewport thấp tắt engine **và khôi phục
sạch** (class, style, `data-state`, `inert`, spacer) với layout xếp chồng như gốc.

Lỗi thật đã tìm thấy bằng các test này và đã sửa: snap `inertia` làm một cú cuộn vọt qua 2 Section; trạng thái Section lệch
timeline sau `ScrollTrigger.refresh()` (mở bằng `#tools` ra nhầm Hero); carousel mất vị trí khi Section bị ẩn.

## D09 — Lighting (LT01–LT17)

| ID | Đã kiểm tra | Cách |
|---|---|---|
| LT01 Export | JSON đúng schema; energy giữ nguyên | Python + crosscheck |
| LT02 Phát hiện | loại `hide_render`, collection tắt (kể cả cha), ngoài View Layer, object không phải đèn | Python |
| LT03 Tọa độ | hướng, trục X/Y, vị trí khớp ma trận độc lập tới 1e-7 trên 6 đèn; Y_UP ≡ Z_UP | Python + Node |
| LT04–07 Loại đèn | Point/Spot/Sun/Area → đúng lớp Three.js; decay=2, distance=0 | Node |
| LT07 Area | RectAreaLight; không khả dụng → SpotLight xấp xỉ + log + không đổ bóng | Node |
| LT08 Cường độ | công thức từng loại; nón Spot Cycles ≡ Three.js tới 1e-9; `E = I/d²` giữ nguyên sau bù scale | Node |
| LT09 Màu | gán Linear sRGB, không convert | Node |
| LT10 Color mgmt | `2^stops`; AgX ghi chú "không giống hệt"; Look/Gamma ngoài hỗ trợ có log; một cổng ghi duy nhất | Node |
| LT11 Fallback | 404, JSON sai cú pháp, `lights` rỗng, không entry hợp lệ, thiếu `lights`, tắt cờ → rig JS; rig JS **còn sáng trong lúc fetch**, chỉ tắt sau thành công; log `Lighting: fallback JS` + `Reason:` | Node + trình duyệt |
| LT12 HDRI | không đụng tới (giữ nguyên) | — |
| LT13 Transform | vị trí đèn trong scene = `s·(p−center)+(0,y,0)`; Area scale thủ công; Point/Spot bù `s²` | Node |
| LT14 Ổn định | Group là con của Scene, không phải của logo | Node |
| LT15 Bóng | đúng 1 đèn `castShadow`, bỏ AREA; map nhỏ hơn trên mobile; Sun trong Group vẫn bao phủ logo | Node |
| LT16 Vệ tinh | một rig chung | thiết kế + trình duyệt (render thật) |
| LT17 Mobile | chạy trong viewport 390×844 / 560×620 | C, D |

Trong Hero thật (asset của bạn, JSON mẫu 1 đèn Point 1800 W): log `Lighting: hero_lighting.json loaded`, canvas hiển thị,
không lỗi runtime; JSON 404 → fallback có lý do cụ thể. Ảnh chụp đã xem bằng mắt: logo sáng, có bóng, không cháy.

## D10 — Regression
Không lỗi JavaScript runtime ở cả bốn scenario; Header sticky giữ nguyên (Stage đặt đúng dưới header, cả mobile 82px);
Hero cao đúng bằng Stage; Footer và Contact còn tới được; carousel dự án không mất vị trí; mọi script sao/carousel/form chạy từ
`js/features/` (nội dung giữ nguyên). Layout khi engine tắt = layout gốc (Section xếp chồng dọc, kiểm tra thứ tự vị trí).

## Bloom (emissive) và quán tính

* Logo không emissive → bloom tắt (mode `auto`). Gán emissive → tự bật; so với cùng emissive nhưng bloom=0:
  +564 000 pixel sáng hơn (quầng sáng), nền xa model đổi trung bình 0,02–0,04/255, model **không biến mất**,
  không có lỗi WebGL. Đã xem ảnh: quầng cam quanh logo.
* Đáp ứng bước (đo bằng mô phỏng): tới 63% mất **0,34 s** (cũ 0,07 s), vượt đích 3,6 %, ổn định ±2 % sau 1,15 s.
  Độc lập tốc độ khung hình 30/60/144 fps (test). Trong trình duyệt: góc hiển thị chậm hơn góc mục tiêu khi kéo;
  thả nhanh có đà; chạm chặn đà; giữ yên rồi thả thì không có đà; cuối cùng dừng chính xác.

## Chưa kiểm thử được (cần bạn xác nhận)

1. **GPU thật / WebGPU native / Safari / Firefox.** Toàn bộ test render chạy trên backend **WebGL2 của WebGPURenderer**
   bằng raster CPU (SwiftShader), không phải WebGPU native và không đo hiệu năng thật. Đặc biệt bloom (MRT) chỉ được xác nhận trên
   đường WebGL2; hãy xem trên máy có WebGPU.
2. **Exporter chưa chạy trong Blender thật.** Test dùng `bpy` giả lập và shim `mathutils`. Toán học (tọa độ, kích thước Area) đã
   đối chiếu độc lập, nhưng tên thuộc tính RNA (`temperature_color`, `normalize`, `exposure`, `use_shadow`) lấy từ source Blender
   và chưa được thử trên Blender 5.2 — lần chạy đầu hãy xem `meta.warnings` trong JSON.
3. **Độ khớp Cycles ↔ Three.js.** Công thức quy đổi đúng theo source (xem `LIGHTING_PIPELINE.md`) nhưng độ sáng/màu cuối cùng
   cần bước hiệu chuẩn bằng render tham chiếu (mục 10 của tài liệu đó).
4. **Thao tác touch thật trên thiết bị** (quán tính khi vuốt bằng ngón tay) — chỉ test được bằng chuột và touch giả lập.
5. `hero_lighting.json` đang là **bản mẫu** từ đèn duy nhất trong GLB cũ; cần ghi đè bằng file xuất thật.
6. Mẹo môi trường test: raster CPU làm `filter: blur()` rất chậm nên test chờ theo điều kiện thay vì ngủ cố định;
   cơ chế "bỏ blur khi khung hình chậm" được thêm vào engine từ quan sát này.

---

## Bản cập nhật Dec 2026

Test Node mới (không cần Three.js): `npm test` chạy thêm
* `tests/paging.test.mjs` — logic thuần: bước wheel, đợt cuộn, snap, kẹp cảm ứng (27 test với lighting-mode);
* `tests/lighting-mode.test.mjs` — 4 chế độ ánh sáng, báo cáo console, `HDRILoader` (thử nhiều URL, timeout);
* `tests/scroll-controller.test.mjs` — mô phỏng `ScrollController` với window/gsap giả (15 test): 30 sự kiện
  wheel → đúng 1 tween, đuôi quán tính không tạo bước thứ hai, nội dung cuộn được, footer, header = 1 tween,
  kẹp ±1 Section trên cảm ứng.

**Chưa kiểm thử được trong môi trường soạn** (cần trình duyệt thật + asset của bạn): cảm giác cuộn trên
touchpad/điện thoại thật, hiển thị `logo.webp` động có alpha và favicon WebP trên Safari / Firefox, nạp `hero_hdri.exr` trên
WebGPU thật, và các test trình duyệt cũ (`npm run test:browser`) — chạy lại ở máy bạn.

Đợt 2 (Universal Texture, font, FPS): thêm
* `tests/universal-material.test.mjs` — THREE giả: color space / flipY / anisotropy, ORM một texture cho 3 map,
  40 mesh → 1 material, geometry/tên giữ nguyên, giải phóng material + texture gốc đúng một lần, mesh thiếu UV,
  `side` auto/front/double, alpha cutout/blend/opaque, thiếu BC / ORM / E, báo cáo;
* `tests/hero-support.test.mjs` — `toCssSize` (chặn giá trị lạ), `applyHeroTypography`, `FpsMeter` (60 fps,
  khung chậm nhất, khoảng nghỉ không tạo FPS giả), `formatFps`, `?fps=`.
Tổng test Node chạy được trong môi trường soạn: 83 pass (3 file dùng `three/webgpu` cần `npm i` đầy đủ ở máy bạn).
Chưa kiểm thử trên trình duyệt thật: lên texture WebP trên WebGPU (kiểm tra hướng UV / flipY), độ sáng emissive,
FPS thực tế sau khi đổi default.

Đợt 3: `tests/universal-material.test.mjs` thêm 5 test Emissive Intensity (giá trị khởi tạo, đổi tức thì cho mọi
material dùng chung, không đổi → không đụng, 0 / âm / NaN, thiếu texture Emissive). Tổng test Node chạy được: 88 pass.
Chưa kiểm thử trên trình duyệt thật: WebP động làm logo / favicon, độ chói bloom khi đổi Emissive Intensity.

