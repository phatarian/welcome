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
  features/                 stars.js · project-carousel.js · contact-form.js · brand.js (logo + favicon)
  transition/               TransitionEngine.js · SectionManager.js · ScrollController.js · paging.js (logic cuộn thuần)
  hero/
    config.js               ★ HERO (scale, quỹ đạo, tốc độ, HDRI), FONT, PERF, SUBMODEL_MATERIAL, LOOK, BLOOM, INERTIA, SHADOW, CAMERA, LOGO, ORBIT, ASSETS
    typography.js · fps.js · universal-material.js   cỡ chữ Hero · đo FPS · material dùng chung của sub-model
    submodel-modes.js       Ba chế độ material: default · metallic · emissive
    hero.js                 Renderer, scene, vòng lặp, tương tác, vệ tinh, HDRI
    model-utils.js          fitModel, getLogoRadius, registerModelMeshes, splitSubModels
    bloom.js                Bloom chọn lọc cho vật liệu Emissive
    inertia.js              Vật lý quán tính khi xoay logo (thuần)
  lighting/                 LightingLoader · LightFactory · LightConverter ·
                            LightingFallback · ColorManagement · ShadowManager ·
                            HDRILoader (EXR) · LightingMode (chọn chế độ + log)
scripts/blender/export_lighting.py   Exporter chạy trong Blender
asset/lighting/hero_lighting.json    Bản mẫu (ghi đè bằng file xuất thật)
```

Thứ tự CSS và thứ tự khởi tạo JS giữ **đúng** như file gốc (cascade không đổi).

## 2. Muốn chỉnh gì → sửa ở đâu

| Việc | Nơi sửa |
|---|---|
| Kích thước model chính / vệ tinh | `HERO.heroScale` / `HERO.submodelScale` (`js/hero/config.js`) |
| Đường kính quỹ đạo, tốc độ vệ tinh | `HERO.orbitDiameter` / `HERO.submodelSpeed` |
| Độ sáng Emissive của sub-model | `HERO.submodelEmissiveIntensity` |
| Độ sáng tổng của đèn | `LOOK.lightingScale` (`js/hero/config.js`) |
| Màu/độ sáng rig dự phòng (key/fill/rim) | `LOOK.keyIntensity` … |
| Cường độ / góc xoay HDRI (Y, độ) | `HERO.hdriIntensity` / `HERO.hdriRotation` |
| Cỡ chữ Hero (tiêu đề, dòng trên/dưới, mobile, hệ số chung) | `FONT` (`js/hero/config.js`) |
| FPS trong console, pixel ratio, MSAA | `PERF` (`js/hero/config.js`); URL `?fps=off` / `?fps=on` |
| Material + texture dùng chung của sub-model | `SUBMODEL_MATERIAL` + `ASSETS.textures` (`asset/textures/*.webp`) |
| Font (hero / tiêu đề / nội dung) | `@font-face` ở `css/base.css` ← `asset/fonts/{hero,title,text}.ttf` |
| Logo Header + favicon | `asset/images/logo.webp` (`<img id="logoImage">` + `<link id="siteIcon">`, `js/features/brand.js`) |
| Cách cuộn từng Section (wheel / chạm) | `ScrollController.js`, hằng số `WHEEL` trong `paging.js` |
| **Bloom Emissive** | `BLOOM` (`mode`, `strength`, `radius`, `threshold`) |
| **Độ "nặng" khi kéo logo** | `INERTIA` (`stiffness`, `damping`, `friction`, `releaseGain`, `maxSpin`) |
| Chất lượng bóng | `SHADOW` |
| Giá trị chuyển cảnh 3D (−24%, −420px, 24°, 0.78, blur 12) | `TRANSITION` trong `TransitionEngine.js` |
| Độ mượt scrub / thời gian snap | `DEFAULTS` trong `TransitionEngine.js` |
| Cập nhật ánh sáng | Chạy `scripts/blender/export_lighting.py` trong Blender → `asset/lighting/hero_lighting.json` |

Thêm `?lookdev` vào URL để có `window.PHATARIAN` (chỉnh trực tiếp trong DevTools:
`setExposure`, `setLightingScale`, `reloadLighting()`, `getOrbit()`, `bloom`…).
Thêm `?debug` để có `window.__transitionEngine`.
