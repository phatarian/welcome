# asset/

Thư mục này CHỈ chứa tài nguyên (không có code). Các file nhị phân
(glb, hdr/exr, png…) do bạn tự cập nhật; bản bàn giao này không kèm theo.

Cấu trúc mà code đang đọc (xem `js/hero/config.js` → `ASSETS`, `rawURL()`):

```
asset/
├── lighting/
│   └── hero_lighting.json        ← xuất từ Blender (scripts/blender/export_lighting.py)
├── hdri/studio_wizja_02_2k.hdr   ← HDRI giữ nguyên
├── models/
│   ├── LogoModel.glb
│   └── logo/*.glb                ← vệ tinh (liệt kê qua GitHub API)
└── textures/…
```

`hero_lighting.json` trong gói này là BẢN MẪU quy đổi từ đèn Point duy nhất
của `hero_lighting.glb` cũ (1800 W). Hãy ghi đè bằng file xuất thật từ Blender.
