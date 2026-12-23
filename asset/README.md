# asset/

Thư mục này CHỈ chứa tài nguyên (không có code). Các file nhị phân
(glb, hdr/exr, png…) do bạn tự cập nhật; bản bàn giao này không kèm theo.

Cấu trúc mà code đang đọc (xem `js/hero/config.js` → `ASSETS`, `rawURL()`):

```
asset/
├── lighting/
│   └── hero_lighting.json        ← xuất từ Blender (scripts/blender/export_lighting.py)
├── hdri/
│   ├── hero_hdri.exr             ← HDRI môi trường của Hero (EXRLoader)
│   └── studio_wizja_02_2k.hdr    ← HDRI cũ: chỉ dùng khi cả EXR và JSON đều lỗi
├── images/logo.webp              ← logo Header + favicon (WebP, có alpha; động hoặc tĩnh đều được)
├── textures/                     ← UNIVERSAL TEXTURE của mọi sub-model (dùng chung)
│   ├── software_logo_master_BC.webp    RGB: Base Color · A: Alpha
│   ├── software_logo_master_ORM.webp   R: AO · G: Roughness · B: Metallic
│   └── (Emissive)                      dùng chung map _BC.webp
├── fonts/
│   ├── hero.ttf                  ← chữ chính PHATARIAN
│   ├── title.ttf                 ← mọi tiêu đề (h2, h3)
│   └── text.ttf                  ← nội dung (đoạn văn, nhãn, menu, form)
├── models/
│   ├── LogoModel.glb
│   └── logo/*.glb                ← vệ tinh (liệt kê qua GitHub API)
└── textures/…
```

`hero_lighting.json` trong gói này là BẢN MẪU quy đổi từ đèn Point duy nhất
của `hero_lighting.glb` cũ (1800 W). Hãy ghi đè bằng file xuất thật từ Blender.
