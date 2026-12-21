# PHATARIAN — Welcome site

Trang giới thiệu PHATARIAN: Hero WebGPU (logo 3D + vệ tinh), 3D Carousel
Transition giữa các Section, và pipeline ánh sáng **Blender → JSON → Three.js**.

Không cần build. Chỉ cần serve thư mục này như file tĩnh.

> **Chạy local**: `python3 -m http.server 8080` rồi mở `http://localhost:8080`.
> Trang dùng ES module (`js/main.js`) nên **không chạy khi mở trực tiếp bằng
> `file://`** — cần một static server (GitHub Pages, Netlify, `http.server`…).
> Triển khai: đưa lên **toàn bộ thư mục** (`index.html`, `css/`, `js/`, `asset/`).

---

## 1. Cấu trúc

```
index.html                  Markup thuần + <link>/<script> (không còn CSS/JS inline)
css/
  base.css                  Token, reset, nền, header, footer
  sections.css              Hero, Capabilities, Carousel dự án, Tools, Contact, dialog
  responsive.css            Media query (phải nằm SAU base + sections)
  transition.css            Giao diện Transition Engine (chỉ có tác dụng khi engine bật)
js/
  main.js                   Điểm vào; mỗi tính năng độc lập, lỗi một nơi không kéo theo nơi khác
  features/                 stars.js · project-carousel.js · contact-form.js
  transition/               TransitionEngine.js · SectionManager.js · ScrollController.js
  hero/
    config.js               ★ LOOK, BLOOM, INERTIA, SHADOW, CAMERA, LOGO, ORBIT, ASSETS
    hero.js                 Renderer, scene, vòng lặp, tương tác, vệ tinh, HDRI
    model-utils.js          fitModel, getLogoRadius, registerModelMeshes, listSubModels
    bloom.js                Bloom chọn lọc cho vật liệu Emissive
    inertia.js              Vật lý quán tính khi xoay logo (thuần, có test)
  lighting/                 LightingLoader · LightFactory · LightConverter ·
                            LightingFallback · ColorManagement · ShadowManager
scripts/blender/export_lighting.py   Exporter chạy trong Blender
asset/lighting/hero_lighting.json    Bản mẫu (ghi đè bằng file xuất thật)
docs/                       Hướng dẫn, changelog, kết quả test
tests/                      Node (lighting, inertia, bloom), Python (exporter), trình duyệt
```

Thứ tự CSS và thứ tự khởi tạo JS giữ **đúng** như file gốc (cascade không đổi).

## 2. Muốn chỉnh gì → sửa ở đâu

| Việc | Nơi sửa |
|---|---|
| Độ sáng tổng của đèn | `LOOK.lightingScale` (`js/hero/config.js`) |
| Màu/độ sáng rig dự phòng (key/fill/rim) | `LOOK.keyIntensity` … |
| Cường độ HDRI | `LOOK.environmentIntensity` |
| **Bloom Emissive** | `BLOOM` (`mode`, `strength`, `radius`, `threshold`) |
| **Độ "nặng" khi kéo logo** | `INERTIA` (`stiffness`, `damping`, `friction`, `releaseGain`, `maxSpin`) |
| Chất lượng bóng | `SHADOW` |
| Giá trị chuyển cảnh 3D (−24%, −420px, 24°, 0.78, blur 12) | `TRANSITION` trong `TransitionEngine.js` |
| Độ mượt scrub / thời gian snap | `DEFAULTS` trong `TransitionEngine.js` |
| Cập nhật ánh sáng | Xuất lại JSON từ Blender → `docs/LIGHTING_PIPELINE.md` |

Thêm `?lookdev` vào URL để có `window.PHATARIAN` (chỉnh trực tiếp trong DevTools:
`setExposure`, `setLightingScale`, `reloadLighting()`, `getOrbit()`, `bloom`…).
Thêm `?debug` để có `window.__transitionEngine`.

## 3. Tài liệu

* `docs/LIGHTING_PIPELINE.md` — export/update ánh sáng, schema, công thức quy đổi, hiệu chuẩn (D06)
* `docs/TRANSITION_ENGINE.md` — kiến trúc và hành vi chuyển cảnh
* `docs/CHANGELOG.md` — thay đổi so với source gốc (D07)
* `docs/TEST_RESULTS.md` — kết quả kiểm thử (D08–D10) và những gì **chưa** kiểm thử được

## 4. Kiểm thử

```bash
npm i                      # chỉ cho tooling test; site không cần
npm test                   # lighting + inertia + bloom (Node)
npm run test:exporter      # exporter Blender (shim mathutils) + đối chiếu chéo với JS
PHATARIAN_ASSETS=/đường/dẫn/chứa/asset npm run test:browser
                           # Chromium headless: transition, lifecycle, mobile, lighting, bloom, inertia
```
