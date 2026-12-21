# 3D Carousel Transition Engine

Chuyển cảnh giữa các Section (Hero → Capabilities → Experience → Tools → Contact) bằng hiệu ứng
**3D Depth Carousel** điều khiển trực tiếp bằng thao tác cuộn.

## Kiến trúc

```
<main id="story">
  <div id="stage">            ← Viewport Stage, được pin (CSS perspective)
    <section id="about">…     ← Section = mặt phẳng 3D độc lập
    <section id="skills">…
    …
  </div>
</main>                       ← <footer> nằm sau, tới được bình thường

ScrollController  → DUY NHẤT 1 ScrollTrigger (pin + scrub 0.8 + snap)
  └ Timeline tổng
      └ Timeline từng cặp (current → next)  ← TransitionEngine
SectionManager    → state / visibility / interaction của từng Section
```

| Module | Việc |
|---|---|
| `TransitionEngine.js` | Giá trị chuyển cảnh (`TRANSITION`), dựng timeline, bật/tắt, anchor, hash, hiệu năng |
| `SectionManager.js` | `active / incoming / outgoing / hidden`, `inert`, pointer-events, `display:none` |
| `ScrollController.js` | Pin, scrub, snap, `goTo`/`step`, wheel (desktop), kẹp ±1 Section (cảm ứng), `settle`, dọn dẹp |
| `paging.js` | Logic thuần của cuộn từng Section (đích của một bước, snap, giới hạn cảm ứng) — có test Node |
| `css/transition.css` | Mọi style của engine, nằm dưới `html.is-3d-transition` |

## Giá trị chuyển cảnh (đúng spec §2.2)

| | Exit (Section hiện tại) | Enter (Section kế tiếp) |
|---|---|---|
| Translate Y | 0 → −24% | +24vh → 0 |
| Translate Z | 0 → −420px | −420px → 0 |
| Rotate X | 0° → +24° | −24° → 0° |
| Scale | 1 → 0.78 | 0.78 → 1 |
| Opacity | 1 → 0 | 0 → 1 |
| Blur | 0 → 12px | 12px → 0 |

Exit và Enter chạy **đồng thời**, cùng easing (`power2.inOut`) nên transform / opacity / blur đồng bộ.
Easing này được áp ở **lớp cuộn** (tween của một bước wheel, của header, và của snap); timeline từng
cặp Section chạy **tuyến tính** theo vị trí cuộn (`TRANSITION.pairEase = "none"`). Nhờ vậy một bước vẫn
có hình dạng `power2.inOut`, còn bấm Section ở xa thì chạy một mạch — nếu mỗi cặp tự có ease thì chuyển
động về 0 ở mỗi ranh giới và bị khựng ở từng Section trung gian.
Thứ tự chồng (z-index) đảo đúng giữa chuyển cảnh và đảo ngược chính xác khi cuộn ngược.

## Hành vi

* **Scrub 0.8**, **reverse** chính xác, **snap** chỉ dừng tại ranh giới Section. Snap tắt `inertia`
  (không vọt qua nhiều Section vì một cú vuốt mạnh) nhưng vẫn đi theo hướng cuộn.
* **Desktop — một lần cuộn = một Section.** `wheel` được chặn mặc định (listener non-passive) và đổi thành
  một tween cuộn mượt tới ranh giới liền kề (≈ 0.75 s). Trong lúc tween chạy và cho tới hết đợt cuộn
  (con lăn xoay nhanh / quán tính touchpad: khoảng lặng > 110 ms, hoặc delta tăng vọt = vuốt lại) mọi
  sự kiện wheel bị bỏ qua. Ngoại lệ để trình duyệt cuộn: nội dung bên trong Section còn cuộn được
  (và đuôi quán tính của lần cuộn đó), cuộn ngang, `ctrl+wheel`, hộp thoại liên hệ đang mở, Hero + lên,
  Section cuối + xuống (→ footer). Cuộn ngược từ footer dừng đúng tại Section cuối.
* **Mobile — không trượt quá đà.** Giữ cuộn cảm ứng gốc (kể cả cuộn nội dung bên trong Section) nhưng vị trí
  cuộn bị kẹp trong ±1 Section quanh nơi bắt đầu chạm, kể cả quán tính sau khi nhấc tay; snap dự phòng
  cũng tôn trọng giới hạn này. Chạm lại giữa chừng là bắt đầu một cử chỉ mới.
* **Header — cuộn thẳng một mạch.** Bấm Section ở xa = MỘT tween liên tục (0.45 s + 0.3 s/Section, tối đa
  2.2 s), snap không chen vào khi tween đang chạy; wheel/chạm/phím giữa chừng sẽ giành lại quyền điều khiển.
* Kéo thanh cuộn và bàn phím (PageDown, Space, Home/End) đi qua snap dự phòng (directional).
* Chỉ Section đứng yên mới nhận tương tác; các Section khác `pointer-events:none` + `inert`
  (không focus được). Section cách ≥ 1 vị trí là `display:none` → hero WebGPU và carousel tự dừng render.
* **Anchor** (`#about`, `#skills`, …) và `location.hash` được chặn và chuyển thành cuộn tới đúng vị trí
  (cuộn mượt, hủy khi người dùng cuộn). Mở trang với `#tools` vào thẳng Tools.
* Nội dung cao hơn Stage (mobile dọc, màn hình thấp): cuộn **bên trong** Section; hết nội dung thì cử chỉ kế
  tiếp chuyển sang Section khác. Không khóa cuộn dọc trên cảm ứng, không chặn touch mặc định.
* Resize / xoay màn hình: ScrollTrigger refresh, trạng thái Section được đồng bộ lại, và tự snap về
  ranh giới gần nhất.

## Khi nào engine tự tắt (trang giữ NGUYÊN layout gốc, các Section xếp chồng dọc)

* GSAP/ScrollTrigger không tải được (CDN lỗi);
* `prefers-reduced-motion: reduce`;
* viewport quá thấp (Stage < 480px, ví dụ điện thoại nằm ngang).

Bật/tắt lại khi điều kiện đổi; mỗi lần có dọn dẹp đầy đủ (không tích lũy ScrollTrigger / pin-spacer).

## Hiệu năng

* Chỉ Section đang chuyển cảnh mới có `will-change`; `filter` bị bỏ hẳn khi blur = 0.
* Thiết bị yếu (≤ 4 lõi, ≤ 4 GB, hoặc điện thoại): blur giảm còn 1/3.
* **Thích ứng khi chạy**: nếu ≥ 50% khung hình trong lúc chuyển cảnh chậm hơn 45 ms, blur bị bỏ hẳn
  (vẫn giữ chuyển động 3D) và có log `Transition: slow frames detected → blur disabled`.

## Chỗ khác với brief (có chủ đích)

1. **Stage = `100svh − header`**, không phải 100svh: header là `sticky` và nằm trong luồng, còn Hero vốn đã
   cao đúng `100svh − header`. Giữ header và Hero y nguyên (yêu cầu bảo toàn 100%).
2. Section ngắn được canh giữa theo chiều dọc trong Stage (`margin-block:auto`) cho cân đối; layout gốc
   khi engine tắt không đổi.
3. Snap `inertia:false` (xem trên).

## Tinh chỉnh nhanh

Hằng số `WHEEL` (`paging.js`): `gapMs`, `minDelta`, `accelRatio`, `accelMin`; thời lượng `travelDuration`.
`DEFAULTS` trong `TransitionEngine.js`: `scrub`, `scrollPerTransition` (độ dài cuộn mỗi lần chuyển, tính theo
chiều cao Stage), `snapDuration`, `minStageHeight`, `lowPowerBlurScale`, `adaptiveBlur`, `slowFrameMs`.
