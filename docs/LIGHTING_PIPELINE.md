# Lighting Pipeline — Blender → JSON → Three.js  (D06)

```
Blender (Cycles)  ──export_lighting.py──▶  asset/lighting/hero_lighting.json
                                               │
                  js/lighting/LightingLoader ◀─┘   fetch → validate → convert → create
                                               │
                     rig JSON thành công ──────┴──▶ tắt rig JS cũ (CHỈ sau khi xong)
                     lỗi bất kỳ ───────────────────▶ giữ rig JS Key/Fill/Rim + log lý do
```

## 1. Cập nhật ánh sáng (quy trình thường dùng)

1. Mở `.blend`, chỉnh đèn Cycles như bình thường.
2. Xuất JSON — chọn một cách:
   * **Text Editor**: mở `scripts/blender/export_lighting.py` → *Run Script*. Nếu `.blend` đã lưu,
     file ghi vào `<thư mục .blend>/asset/lighting/hero_lighting.json`.
   * **File ▸ Export ▸ PHATARIAN Lighting (.json)** (sau khi chạy script một lần) — tự chọn đường dẫn.
   * **Dòng lệnh**:
     `blender -b scene.blend --python scripts/blender/export_lighting.py -- --output asset/lighting/hero_lighting.json`
3. Commit file JSON. Không cần sửa code.
4. Xem nhanh không cần reload: mở trang với `?lookdev`, chạy `PHATARIAN.reloadLighting()` trong Console.

Console khi thành công: `Lighting: hero_lighting.json loaded` + bảng (Name, Type, Converted Intensity, Unit,
Applied, Three, Shadow). Khi lỗi: `Lighting: fallback JS` + `Reason: …` (ví dụ `HTTP 404 …`,
`JSON syntax error …`, `"lights" is empty`, `No valid light entries — Key: missing/invalid position …`).

## 2. Exporter nhận gì

* Mọi Light Object trong **Scene hiện tại**, không phân biệt tên: `POINT`, `SPOT`, `SUN`, `AREA`.
* Chỉ đèn **đang bật render**: `hide_render == False`, nằm trong View Layer hiện tại, và thuộc ít nhất một
  Collection không bị tắt Render (cả cha). Đèn bị loại được liệt kê ở `meta.skipped_hidden_lights`.
* Energy **giữ nguyên** giá trị nguồn (W cho Point/Spot/Area, W/m² cho Sun); không clamp, không nhân hệ số.
* Màu Linear RGB (`light.color`, nhân thêm màu nhiệt độ nếu bật Temperature, và Emission node nếu có).
* Kích thước Area đã nhân scale object (giống Cycles).
* Đọc thêm khi có: `exposure`, `normalize`, `radius`, `angle`, `spread`, `use_shadow`.

## 3. Schema (`version: 1`)

```jsonc
{
  "version": 1,
  "meta": { "coordinate_system": "Y_UP", "quaternion_order": "xyzw", "blender_version": "5.2", "warnings": [] },
  "lights": [
    { "name": "Key", "type": "AREA",
      "position": [x,y,z], "quaternion": [x,y,z,w], "direction": [x,y,z],
      "color": [r,g,b],              // Linear RGB
      "energy": 250, "energy_unit": "W",
      "size": 2, "size_y": 1, "shape": "RECTANGLE", "spread": 3.14159 },
    { "name": "Fill", "type": "POINT", "position": [..], "quaternion": [..], "color": [..], "energy": 300, "radius": 0.1 },
    { "name": "Spot", "type": "SPOT",  "position": [..], "quaternion": [..], "color": [..], "energy": 500,
      "spot_size": 0.8, "spot_blend": 0.3 },        // radian / 0..1
    { "name": "Sun",  "type": "SUN",   "direction": [..], "quaternion": [..], "color": [..], "energy": 3 }
  ],
  "colorManagement": { "view_transform": "AgX", "look": "None", "exposure": 0, "gamma": 1 }
}
```

Trường bắt buộc: POINT (position, color, energy) · SPOT (+ spot_size, spot_blend, hướng) ·
SUN (hướng hoặc quaternion, color, energy) · AREA (position, quaternion, color, energy, size, shape; `size_y`
với RECTANGLE/ELLIPSE). Entry hỏng bị bỏ qua có cảnh báo; **không còn entry hợp lệ nào → fallback**.
`meta.coordinate_system` có thể là `Z_UP` (loader tự đổi bằng cùng một phép biến đổi).

## 4. Hệ tọa độ

Một phép biến đổi duy nhất `C = Rx(−90°)`: `(x, y, z) → (x, z, −y)`.

* vị trí `p' = C·p`, hướng `d' = C·d`, xoay `R' = C·R` (nhân **trái**).
* Nhờ nhân trái, trục cục bộ của đèn giữ nguyên ý nghĩa: đèn Blender phát về **−Z cục bộ**,
  RectAreaLight/SpotLight của Three.js cũng vậy; chiều rộng = X, chiều cao = Y. (Nhân liên hợp
  `C·R·C⁻¹` chỉ đúng khi cả trục cục bộ bị đổi tên — không phải trường hợp đèn.)
* Đã kiểm tra bằng ma trận độc lập: hướng, trục X/Y và vị trí khớp tới 1e-7 (xem `docs/TEST_RESULTS.md`).

## 5. Quy đổi đơn vị  (`js/lighting/LightConverter.js`)

Đối chiếu source Cycles (`light.cpp`, `kernel/light/area.h`, Blender 4.0 → 5.x) và Three.js r178
(Lambert = albedo/π, không có hệ số hiệu suất phát quang 683 lm/W):

| Blender | Công thức Cycles | Three.js | Giá trị gán |
|---|---|---|---|
| POINT, P [W] | I = P / 4π  [W/sr] | `PointLight` (cd) | `P / 4π` |
| SPOT, P [W] | như POINT (nón chỉ che sáng) | `SpotLight` | `P / 4π` + nón |
| SUN, S [W/m²] | E = S | `DirectionalLight` | `S` |
| AREA, P [W] | L = P / (π·A) | `RectAreaLight` (nit) | `P / (π·A)` |

* Nón Spot: cả hai bên đều là smoothstep tuyến tính theo cosθ nên giải **chính xác**
  `penumbra = 1 − acos(cosHalf + (1−cosHalf)·blend) / half` (đã test trùng tới 1e-9).
* Area `DISK/ELLIPSE` → hình chữ nhật **cùng diện tích**; `spread < 180°` không có trong Three.js
  (hướng giữ nguyên, độ tập trung thì không). Cả hai đều được ghi log.
* `light.exposure` nhân `2^stops`; `normalize = false` dùng công thức Cycles tương ứng.
* **Bù scale model**: Point/Spot nhân thêm `s²` (`s` = scale chuẩn hóa model × scale responsive) để độ rọi
  trên logo không đổi so với Blender; Sun và Area không phụ thuộc khoảng cách nên không đổi.
  Tắt bằng `LOOK.compensateModelScale = false` khi cần so sánh.
* `LOOK.lightingScale` là hệ số tổng duy nhất, áp dụng **sau** quy đổi.

> **Cảnh báo về GLB cũ**: glTF exporter ở chế độ *Standard* nhân thêm 683 lm/W
> (`hero_lighting.glb` cũ: 97 832 cd = 1800 W × 683 / 4π). Three.js không chia lại 683, nên nạp thẳng
> giá trị đó sẽ sáng gấp 683 lần. Pipeline JSON dùng Watt gốc nên không gặp vấn đề này.

## 6. Color management  (`ColorManagement.js` — nơi **duy nhất** ghi tone mapping/exposure)

`AgX → AgXToneMapping`, `Standard → NoToneMapping`, `Khronos PBR Neutral → NeutralToneMapping`;
`Filmic/ACES → ACESFilmic` (xấp xỉ, có log). Look khác `None` và Gamma ≠ 1 **bị bỏ qua và ghi log**.
`Exposure_three = 2^Exposure_blender`; không bị áp dụng hai lần.
Không có tuyên bố "giống hệt": AgX của Blender và Three.js là hai bản triển khai khác nhau.

## 7. AREA light trên WebGPURenderer

`RectAreaLightUniformsLib` (WebGLRenderer) **không** dùng được với `WebGPURenderer`. Code dùng
`RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init())` và kiểm tra thực tế khi chạy
(`enableRectAreaLights`). Nếu không khả dụng: `SpotLight` xấp xỉ trường xa (`I = L·A`, góc 90°), có log
`RectAreaLight không khả dụng: <lý do> → dùng SpotLight xấp xỉ`. Không bao giờ bỏ qua âm thầm.
RectAreaLight không đổ bóng (giới hạn của Three.js).

## 8. Bóng

Chỉ **một** đèn `castShadow`: ranking theo độ rọi hiệu dụng lên tâm logo (cd và lux quy về cùng một đại lượng).
Bỏ qua RectAreaLight và SpotLight xấp xỉ AREA. Shadow camera bám bán kính logo; shadow map 1024 trên mobile
(`SHADOW.mobileMapSize`), PointLight (cube map) tối đa 1024.

## 9. Lighting Group

Con trực tiếp của Scene (`Imported_Lighting_Group`), **không** là con của LogoModel → không xoay theo logo.
Thứ tự: đổi hệ tọa độ → căn giữa model → chuẩn hóa scale → đặt đèn. Group dùng đúng phép căn giữa + scale
của `LogoModel.glb`, nên vị trí đèn không bị scale hai lần. Một rig chiếu sáng logo chính và mọi vệ tinh.

## 10. Hiệu chuẩn (bước còn lại cho bạn)

Công thức ở trên đúng theo source, nhưng Cycles (path tracing) và Three.js (rasterizer + IBL) **không thể**
giống nhau 1:1. Để khớp nhất:

1. Render Cycles tham chiếu: cùng model, vật liệu, HDRI, camera, AgX, Exposure 0.
2. Mở trang với `?lookdev`, so sánh cùng góc nhìn; chỉnh `PHATARIAN.setLightingScale(x)` và
   `PHATARIAN.setEnvironment(x)` đến khi khớp.
3. Nếu `lightingScale` ≠ 1 ổn định, ghi giá trị đó vào `LOOK.lightingScale`.
   (Lệch lớn thường do HDRI: Three.js cộng HDRI + đèn; kiểm tra `HERO.hdriIntensity`.)

## 11. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp |
|---|---|
| `fallback JS … HTTP 404` | JSON chưa được commit / sai đường dẫn (`ASSETS.lighting`) |
| `JSON syntax error` | file bị cắt/chỉnh tay sai |
| `No valid light entries — X: …` | thiếu trường bắt buộc / energy = 0 |
| Quá sáng / quá tối | chưa hiệu chuẩn (mục 10); kiểm tra `meta.warnings` |
| Đèn Area biến mất | xem log `RectAreaLight không khả dụng` |

---

## HDRI (EXR) + đèn JSON: chế độ kết hợp và dự phòng

Hero tải **hai nguồn ánh sáng độc lập**, song song:

| Nguồn | Loader | Đường dẫn |
|---|---|---|
| HDRI môi trường | `EXRLoader` (`js/lighting/HDRILoader.js`) | `asset/hdri/hero_hdri.exr` (thử cùng origin → GitHub raw) |
| Đèn Blender | `LightingLoader` | `asset/lighting/hero_lighting.json` |

| `hero_hdri.exr` | `hero_lighting.json` | Chế độ | Áp dụng |
|---|---|---|---|
| ✅ | ✅ | **COMBINED** | HDRI (môi trường + phản chiếu) **và** đèn từ JSON |
| ✅ | ❌ | **HDRI ONLY** | chỉ HDRI (rig JS tắt, không có đèn đổ bóng) |
| ❌ | ✅ | **JSON ONLY** | chỉ đèn JSON (không có môi trường) |
| ❌ | ❌ | **FALLBACK** | rig JS key/fill/rim như phiên bản cũ + `studio_wizja_02_2k.hdr` (nếu còn) |

`LOOK.useImportedLighting = false` vẫn buộc dùng rig JS: khi đó HDRI (nếu có) được giữ cùng rig JS.

**Console luôn in** (không cần `?lookdev`), ví dụ:

```
[Lighting] hero_hdri.exr: ✅ loaded (http://…/asset/hdri/hero_hdri.exr)
[Lighting] hero_lighting.json: ❌ failed — Cannot load lighting JSON — HTTP 404 …
[Lighting] Active mode: HDRI ONLY — hero_hdri.exr environment (no JSON lights)
```

HDRI điều khiển bằng `HERO.hdriIntensity` (envMapIntensity toàn scene) và `HERO.hdriRotation`
(xoay trục Y, độ) trong `js/hero/config.js`. HDRI không hiển thị làm nền.
